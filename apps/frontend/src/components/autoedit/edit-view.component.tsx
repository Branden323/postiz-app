'use client';

// AutoEdit (fork addition): one edit — listen, decide the cuts, render, send to Media.
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import dynamic from 'next/dynamic';
import type { PlayerRef } from '@remotion/player';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import {
  Aspect,
  Channel,
  Fit,
  formatTime,
  isBusy,
  Job,
  RenderRecord,
  Sentence,
  useAutoEdit,
  PreviewData,
} from './autoedit.api';
import { EditActivity } from './bots.component';
import { Timeline } from './timeline.component';

// Remotion's Player only runs in the browser
const PreviewPlayer = dynamic(() => import('./preview.player').then((m) => m.PreviewPlayer), {
  ssr: false,
  loading: () => <div className="w-full aspect-video bg-black rounded-[10px]" />,
});

/** The Render panel's choices; caption fields left undefined use the edit's own caption style. */
export type RenderSettings = {
  aspect: Aspect;
  fit: Fit;
  captions: boolean;
  position?: 'top' | 'middle' | 'bottom';
  highlightColor?: string;
  uppercase?: boolean;
};

const card = 'rounded-[12px] border border-newTableBorder bg-newBgColorInner p-[18px]';
const button =
  'h-[34px] px-[12px] rounded-[8px] bg-btnSimple text-[13px] border border-newTableBorder hover:bg-boxFocused disabled:opacity-50';
const primary = 'h-[40px] px-[18px] rounded-[8px] bg-btnPrimary text-white font-[600] disabled:opacity-50';

export const EditView: FC<{ id: string; onChanged: () => void }> = ({ id, onChanged }) => {
  const t = useT();
  const api = useAutoEdit();
  const toaster = useToaster();
  const [form, setForm] = useState<RenderSettings>({ aspect: '9:16', fit: 'blur', captions: true });
  const { data: job, mutate, error } = useSWR<Job>(
    ['autoedit-edit', id],
    () => api<Job>(`/edits/${id}`),
    { refreshInterval: (latest) => (latest && isBusy(latest) ? 3000 : 0) }
  );

  // the analysis finishing changes the sidebar too
  const lastStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (job && lastStatus.current && lastStatus.current !== job.status) onChanged();
    lastStatus.current = job?.status;
  }, [job, onChanged]);

  const send = useCallback(
    async (path: string, body: unknown) => {
      try {
        const next = await api<Job>(`/edits/${id}${path}`, body);
        await mutate(next, { revalidate: false });
        onChanged();
        return next;
      } catch (err) {
        toaster.show((err as Error).message, 'warning');
        await mutate();
        return null;
      }
    },
    [api, id, mutate, onChanged, toaster]
  );

  if (error) return <div className="text-red-400">{String((error as Error).message)}</div>;
  if (!job) return <div className="text-textItemBlur">{t('loading', 'Loading…')}</div>;

  const title =
    job.sources.length > 1
      ? `${job.sources.length} ${t('autoedit_clips_merged', 'clips merged')}`
      : job.sources[0]?.name || job.id;

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="flex items-center gap-[12px]">
        <div className="text-[20px] font-[600] truncate flex-1">{title}</div>
        <Status job={job} />
      </div>
      <EditActivity id={job.id} />
      {job.status !== 'ready' || !job.edit ? (
        <div className={card}>
          <div className="text-textItemBlur">
            {job.status === 'failed'
              ? t('autoedit_failed', 'The analysis failed — start a new edit.')
              : t('autoedit_analyzing_help', 'Finding pauses and transcribing — this takes about half the length of the footage.')}
          </div>
          <div className="text-textItemBlur text-[13px] mt-[8px]">
            {job.sources.map((s, i) => `${i + 1}. ${s.name} (${formatTime(s.durationMs)})`).join('  ·  ')}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,420px)] mobile:grid-cols-1 gap-[18px] items-start">
          <Editing job={job} send={send} form={form} />
          <div className="flex flex-col gap-[16px]">
            <RenderForm send={send} form={form} setForm={setForm} jobId={job.id} />
            {[...job.renders].reverse().map((r) => (
              <RenderCard key={r.id} render={r} send={send} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const Status: FC<{ job: Job }> = ({ job }) => {
  const t = useT();
  const color =
    job.status === 'ready' ? 'bg-green-400' : job.status === 'failed' ? 'bg-red-400' : 'bg-yellow-300 animate-pulse';
  const text =
    job.status === 'ready'
      ? t('autoedit_analyzed', 'Analyzed')
      : job.status === 'failed'
      ? `${t('autoedit_failed_short', 'Failed')}: ${job.error}`
      : `${job.status === 'queued' ? t('autoedit_waiting', 'Waiting') : t('autoedit_analyzing', 'Analyzing')} — ${job.progress}`;
  return (
    <div className="flex items-center gap-[8px] text-[14px] text-textItemBlur">
      <span className={clsx('w-[8px] h-[8px] rounded-full', color)} />
      {text}
    </div>
  );
};

type Send = (path: string, body: unknown) => Promise<Job | null>;

const Editing: FC<{ job: Job; send: Send; form: RenderSettings }> = ({ job, send, form }) => {
  const t = useT();
  const api = useAutoEdit();
  const edit = job.edit!;
  const [tab, setTab] = useState<'final' | 'source'>('final');
  const playerRef = useRef<PlayerRef | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  // refetch the preview whenever the cut, the settings or the format change
  const version = JSON.stringify([edit.options, edit.durationMs, job.settings]);
  const { data: previewData } = useSWR<PreviewData>(['autoedit-preview', job.id, form.aspect, version], () =>
    api<PreviewData>(`/edits/${job.id}/preview?aspect=${encodeURIComponent(form.aspect)}`)
  );
  const onFrame = useCallback((ms: number) => setCurrentMs((prev) => (Math.abs(prev - ms) >= 100 ? ms : prev)), []);
  const seekFinal = (ms: number, play = false) => {
    const p = playerRef.current;
    if (!p || !previewData) return;
    p.seekTo(Math.round((ms / 1000) * previewData.fps));
    if (play) p.play();
  };
  // the sentence playing in the live preview
  const liveSentence =
    tab === 'final' ? previewData?.sentenceTimes.find((x) => currentMs >= x.startMs && currentMs < x.endMs)?.id ?? null : null;
  const video = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState(0);
  const [playing, setPlaying] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const preview = useRef<{ index: number } | null>(null);
  const [pause, setPause] = useState(edit.options.maxPauseMs);
  // ticked/unticked sentences, saved after a short pause in clicking
  const [removed, setRemoved] = useState<Set<number>>(new Set(edit.options.removeSentenceIds));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => setRemoved(new Set(edit.options.removeSentenceIds)), [edit.options.removeSentenceIds]);
  useEffect(() => setPause(edit.options.maxPauseMs), [edit.options.maxPauseMs]);

  const saveRemoved = (next: Set<number>, delay: number) => {
    setRemoved(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => send('/cuts', { removeSentences: [...next] }), delay);
  };

  const retakes = useMemo(
    () => job.sentences.filter((s) => s.flags.some((f) => f.startsWith('retake-of-'))).map((s) => s.id),
    [job.sentences]
  );

  // --- listening ---
  const seek = (sourceIndex: number, ms: number) => {
    const el = video.current;
    if (!el) return;
    const go = () => {
      el.currentTime = ms / 1000;
      el.play().catch(() => undefined);
    };
    if (sourceIndex !== source) {
      setSource(sourceIndex);
      el.addEventListener('loadedmetadata', go, { once: true });
    } else if (el.readyState >= 1) go();
    else el.addEventListener('loadedmetadata', go, { once: true });
  };

  const playSentence = (s: Sentence) => {
    const out = previewData?.sentenceTimes.find((x) => x.id === s.id);
    if (out && !removed.has(s.id)) {
      setTab('final');
      setPlaying(null);
      seekFinal(Math.max(0, out.startMs - 100), true);
      return;
    }
    // cut (or not in the preview yet): listen to it in its own clip
    setTab('source');
    stopPreview();
    setPlaying(s.id);
    seek(s.source, Math.max(0, s.startMs - 100));
  };

  const stopPreview = () => {
    preview.current = null;
    setPreviewing(false);
  };

  const startPreview = () => {
    if (!edit.segments.length) return;
    preview.current = { index: 0 };
    setPreviewing(true);
    setPlaying(null);
    seek(edit.segments[0].source, edit.segments[0].startMs);
  };

  const onTime = () => {
    const p = preview.current;
    const el = video.current;
    if (!p || !el) return;
    const seg = edit.segments[p.index];
    if (seg && el.currentTime * 1000 >= seg.endMs - 30) {
      p.index++;
      const next = edit.segments[p.index];
      if (!next) {
        el.pause();
        stopPreview();
      } else seek(next.source, next.startMs);
    }
  };

  const src = job.sources[source]?.url || undefined;

  return (
    <div className="flex flex-col gap-[16px]">
      <div className={clsx(card, 'flex flex-col gap-[14px]')}>
        <div className="flex items-center gap-[6px]">
          {(['final', 'source'] as const).map((k) => (
            <button
              key={k}
              onClick={() => {
                if (k === 'final') video.current?.pause();
                else playerRef.current?.pause();
                setTab(k);
              }}
              className={clsx(
                'h-[30px] px-[12px] rounded-[8px] text-[13px] border whitespace-nowrap',
                tab === k ? 'bg-btnPrimary text-white border-btnPrimary font-[600]' : 'bg-btnSimple border-newTableBorder hover:bg-boxFocused'
              )}
            >
              {k === 'final' ? t('autoedit_final_preview', 'Final video') : t('autoedit_source_clips', 'Source clips')}
            </button>
          ))}
          <span className="flex-1" />
          {tab === 'final' && previewData ? (
            <span className="text-[12px] text-textItemBlur">
              {previewData.width}×{previewData.height} · {t('autoedit_preview_note', 'preview — loudness is applied when rendering')}
            </span>
          ) : null}
        </div>
        {tab === 'final' ? (
          previewData ? (
            <div className="flex flex-col gap-[10px] items-center">
              <PreviewPlayer
                playerRef={playerRef}
                onFrame={onFrame}
                data={previewData}
                fit={form.fit}
                showCaptions={form.captions}
                captionOverrides={{ position: form.position, highlightColor: form.highlightColor, uppercase: form.uppercase }}
              />
              <div className="w-full">
                <Timeline data={previewData} currentMs={currentMs} onSeek={(ms) => seekFinal(ms)} />
              </div>
            </div>
          ) : (
            <div className="w-full aspect-video bg-black rounded-[10px] flex items-center justify-center text-textItemBlur text-[13px]">
              {t('autoedit_preview_loading', 'Preparing the preview…')}
            </div>
          )
        ) : null}
        <video
          ref={video}
          src={src}
          controls
          playsInline
          preload="metadata"
          onTimeUpdate={onTime}
          className={clsx('w-full max-h-[360px] bg-black rounded-[10px]', tab !== 'source' && 'hidden')}
        />
        <div className="flex flex-wrap items-center gap-[10px]">
          <div className="text-[22px] font-[700]">
            <span className="text-[16px] font-[500] text-textItemBlur">{formatTime(edit.sourceDurationMs)} → </span>
            {formatTime(edit.durationMs)}
          </div>
          <div className="text-[13px] text-textItemBlur flex-1">
            {edit.segments.length} {t('autoedit_pieces', 'pieces')} · −{formatTime(edit.removed.pausesMs)}{' '}
            {t('autoedit_pauses', 'pauses')}
            {edit.options.removeFillers ? ` · ${edit.removed.fillers} ${t('autoedit_fillers', 'fillers')}` : ''}
            {edit.removed.sentences.length
              ? ` · ${edit.removed.sentences.length} ${t('autoedit_sentences', 'sentences')}`
              : ''}
          </div>
          <button
            className={clsx(button, tab !== 'source' && 'hidden')}
            onClick={() => {
              if (previewing) {
                video.current?.pause();
                stopPreview();
              } else {
                startPreview();
              }
            }}
          >
            {previewing ? `■ ${t('autoedit_stop', 'Stop')}` : `▶ ${t('autoedit_preview_cut', 'Preview cut')}`}
          </button>
        </div>
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-[10px] text-[14px]">
          <span>{t('autoedit_shorten_pauses', 'Shorten pauses over')}</span>
          <input
            type="range"
            min={100}
            max={1500}
            step={50}
            value={pause}
            onChange={(e) => setPause(Number(e.target.value))}
            onMouseUp={() => send('/cuts', { maxPauseMs: pause })}
            onTouchEnd={() => send('/cuts', { maxPauseMs: pause })}
            onKeyUp={() => send('/cuts', { maxPauseMs: pause })}
            className="w-full accent-[var(--new-btn-primary)]"
          />
          <span className="text-textItemBlur">{pause} ms</span>
        </div>
        <div className="flex flex-wrap items-center gap-[10px] text-[14px]">
          <label className="flex items-center gap-[6px] cursor-pointer flex-1">
            <input
              type="checkbox"
              checked={edit.options.removeFillers}
              onChange={(e) => send('/cuts', { removeFillers: e.target.checked })}
            />
            {t('autoedit_cut_fillers', 'Cut filler words (um, uh…)')}
          </label>
          {retakes.length ? (
            <button className={button} onClick={() => saveRemoved(new Set([...removed, ...retakes]), 0)}>
              {t('autoedit_cut_retakes', 'Cut likely retakes')} ({retakes.length})
            </button>
          ) : null}
          {removed.size ? (
            <button className={button} onClick={() => saveRemoved(new Set(), 0)}>
              {t('autoedit_restore_all', 'Restore all')}
            </button>
          ) : null}
        </div>
      </div>

      {job.settings && job.settings.length ? (
        <div className={card}>
          <div className="text-[15px] font-[600]">{t('autoedit_settings', 'Settings')}</div>
          <div className="text-[13px] text-textItemBlur mb-[6px]">
            {t('autoedit_settings_help', 'Effects, text and audio — set by bots through the Postiz MCP; used in every render.')}
          </div>
          <ul className="text-[13px] flex flex-col gap-[2px]">
            {job.settings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={card}>
        <div className="text-[15px] font-[600]">{t('autoedit_transcript', 'Transcript')}</div>
        <div className="text-[13px] text-textItemBlur mb-[10px]">
          {t('autoedit_transcript_help', 'Untick sentences to cut them (slow parts, retakes, off-topic). Click a line to hear it.')}
        </div>
        {job.sentences.length === 0 ? (
          <div className="text-textItemBlur">
            {t('autoedit_no_speech', 'No speech found — pauses are still cut by loudness.')}
          </div>
        ) : null}
        <div className="flex flex-col gap-[2px] max-h-[60vh] overflow-y-auto pe-[4px]">
          {job.sentences.map((s, i) => {
            const cut = removed.has(s.id);
            const newSource = job.sources.length > 1 && (i === 0 || job.sentences[i - 1].source !== s.source);
            return (
              <div key={s.id}>
                {newSource ? (
                  <div className="mt-[10px] mb-[4px] text-[12px] uppercase tracking-wide text-textItemBlur">
                    {t('autoedit_clip', 'Clip')} {s.source + 1} — {job.sources[s.source].name}
                  </div>
                ) : null}
                <div
                  onClick={() => playSentence(s)}
                  className={clsx(
                    'grid grid-cols-[22px_40px_96px_1fr] gap-[8px] items-start px-[8px] py-[7px] rounded-[8px] cursor-pointer hover:bg-boxFocused',
                    (playing === s.id || liveSentence === s.id) && 'bg-boxFocused'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={!cut}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => {
                      const next = new Set(removed);
                      cut ? next.delete(s.id) : next.add(s.id);
                      saveRemoved(next, 500);
                    }}
                    className="mt-[3px]"
                  />
                  <span className="text-textItemBlur">#{s.id}</span>
                  <span className="text-[12px] text-textItemBlur pt-[2px]">
                    {formatTime(s.startMs)}–{formatTime(s.endMs)}
                  </span>
                  <span className={clsx(cut && 'line-through opacity-50')}>
                    {s.text}
                    {s.flags.map((f) => (
                      <span
                        key={f}
                        className={clsx(
                          'ms-[6px] text-[11px] px-[7px] py-[1px] rounded-full',
                          f.startsWith('retake-of-') ? 'bg-red-500/20 text-red-300' : 'bg-yellow-500/20 text-yellow-300'
                        )}
                      >
                        {f.startsWith('retake-of-') ? `${t('autoedit_retake_of', 'retake of')} #${f.slice(10)}` : f}
                      </span>
                    ))}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const Segmented = <T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) => (
  <div className="inline-flex rounded-[8px] border border-newTableBorder overflow-hidden">
    {options.map(([v, label]) => (
      <button
        key={v}
        onClick={() => onChange(v)}
        className={clsx(
          'px-[12px] h-[34px] text-[13px] border-e border-newTableBorder last:border-e-0',
          v === value ? 'bg-btnPrimary text-white font-[600]' : 'bg-btnSimple hover:bg-boxFocused'
        )}
      >
        {label}
      </button>
    ))}
  </div>
);

const RenderForm: FC<{ send: Send; form: RenderSettings; setForm: (f: RenderSettings) => void; jobId: string }> = ({ send, form, setForm, jobId }) => {
  const t = useT();
  const toaster = useToaster();
  const api = useAutoEdit();
  const [busy, setBusy] = useState(false);
  // the edit's own caption style (set by a bot or the defaults) shows until you change it here
  const { data: preview } = useSWR<PreviewData>(['autoedit-preview-style', jobId], () => api<PreviewData>(`/edits/${jobId}/preview?aspect=1:1`));
  const base = preview?.captionStyle;
  const aspect = form.aspect;
  const fit = form.fit;
  const captions = form.captions;
  const position = form.position ?? base?.position ?? 'bottom';
  const color = form.highlightColor ?? base?.highlightColor ?? '#FFE14D';
  const uppercase = form.uppercase ?? base?.uppercase ?? true;
  const setAspect = (v: Aspect) => setForm({ ...form, aspect: v });
  const setFit = (v: Fit) => setForm({ ...form, fit: v });
  const setCaptions = (v: boolean) => setForm({ ...form, captions: v });
  const setPosition = (v: 'top' | 'middle' | 'bottom') => setForm({ ...form, position: v });
  const setColor = (v: string) => setForm({ ...form, highlightColor: v });
  const setUppercase = (v: boolean) => setForm({ ...form, uppercase: v });

  const render = async () => {
    setBusy(true);
    const job = await send('/renders', {
      aspect,
      fit,
      captions,
      // only what was changed here; the rest comes from the edit's caption style
      captionPosition: form.position,
      highlightColor: form.highlightColor,
      uppercase: form.uppercase,
    });
    if (job) toaster.show(t('autoedit_rendering', 'Rendering…'), 'success');
    setBusy(false);
  };

  return (
    <div className={clsx(card, 'flex flex-col gap-[12px]')}>
      <div className="text-[15px] font-[600]">{t('autoedit_render', 'Render')}</div>
      <div className="flex flex-col gap-[4px]">
        <div className="text-[13px] text-textItemBlur">{t('autoedit_format', 'Format')}</div>
        <Segmented
          value={aspect}
          onChange={setAspect}
          options={[
            ['9:16', '9:16 Reels'],
            ['1:1', '1:1'],
            ['4:5', '4:5'],
            ['16:9', '16:9'],
            ['original', t('autoedit_original', 'Original')],
          ]}
        />
      </div>
      <div className="flex flex-col gap-[4px]">
        <div className="text-[13px] text-textItemBlur">
          {t('autoedit_fit_help', "If the picture doesn't match the format")}
        </div>
        <Segmented
          value={fit}
          onChange={setFit}
          options={[
            ['blur', t('autoedit_blur_fill', 'Blur fill')],
            ['crop', t('autoedit_crop', 'Crop')],
            ['contain', t('autoedit_black_bars', 'Black bars')],
          ]}
        />
      </div>
      <label className="flex items-center gap-[6px] text-[14px] cursor-pointer">
        <input type="checkbox" checked={captions} onChange={(e) => setCaptions(e.target.checked)} />
        {t('autoedit_burn_captions', 'Burn in word-by-word captions')}
      </label>
      {captions ? (
        <div className="flex flex-wrap items-center gap-[10px] text-[14px]">
          <Segmented
            value={position}
            onChange={setPosition}
            options={[
              ['top', t('autoedit_top', 'Top')],
              ['middle', t('autoedit_middle', 'Middle')],
              ['bottom', t('autoedit_bottom', 'Bottom')],
            ]}
          />
          <label className="flex items-center gap-[6px]">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-[36px] h-[30px] bg-transparent" />
            {t('autoedit_highlight', 'Highlight')}
          </label>
          <label className="flex items-center gap-[6px] cursor-pointer">
            <input type="checkbox" checked={uppercase} onChange={(e) => setUppercase(e.target.checked)} />
            CAPS
          </label>
        </div>
      ) : null}
      <div className="flex items-center gap-[10px]">
        <button className={primary} disabled={busy} onClick={render}>
          {t('autoedit_render', 'Render')}
        </button>
        <span className="text-[13px] text-textItemBlur">{t('autoedit_render_once', 'Render once per format.')}</span>
      </div>
    </div>
  );
};

const RenderCard: FC<{ render: RenderRecord; send: Send }> = ({ render: r, send }) => {
  const t = useT();
  const api = useAutoEdit();
  const toaster = useToaster();
  const { data: channels } = useSWR<Channel[]>(r.status === 'done' && !r.postiz ? 'autoedit-channels' : null, () =>
    api<Channel[]>('/channels')
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const dot =
    r.status === 'done' ? 'bg-green-400' : r.status === 'failed' ? 'bg-red-400' : 'bg-yellow-300 animate-pulse';

  const toPostiz = async () => {
    setSending(true);
    const job = await send(`/renders/${r.id}/postiz`, { channelIds: picked, postText: text });
    if (job) {
      toaster.show(
        picked.length
          ? t('autoedit_sent_draft', 'In Media, with a draft post')
          : t('autoedit_sent_media', 'Added to Media'),
        'success'
      );
    }
    setSending(false);
  };

  return (
    <div className={clsx(card, 'flex flex-col gap-[10px]')}>
      <div className="flex items-center gap-[8px] text-[14px]">
        <span className={clsx('w-[8px] h-[8px] rounded-full', dot)} />
        <span className="font-[600] flex-1">
          {r.kind === 'clip' ? `${t('autoedit_clip_render', 'Clip')}${r.label ? ` "${r.label}"` : ''} · ` : ''}
          {r.aspect} · {r.fit}
          {r.captions ? ` · ${t('autoedit_captions', 'captions')}` : ''}
        </span>
        <span className="text-textItemBlur text-[13px]">
          {r.status === 'done'
            ? `${r.width}×${r.height} · ${formatTime(r.durationMs)}`
            : r.status === 'failed'
            ? t('autoedit_failed_short', 'Failed')
            : `${r.status} ${r.progress}%`}
        </span>
      </div>
      {r.status === 'failed' ? <div className="text-red-400 text-[13px]">{r.error}</div> : null}
      {r.status === 'queued' || r.status === 'rendering' ? (
        <div className="h-[6px] rounded-full bg-btnSimple overflow-hidden">
          <div className="h-full bg-btnPrimary transition-all" style={{ width: `${r.progress}%` }} />
        </div>
      ) : null}
      {r.status === 'done' && r.previewUrl ? (
        <>
          <video
            src={r.previewUrl}
            poster={r.thumbUrl || undefined}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[420px] bg-black rounded-[10px]"
          />
          <a href={r.previewUrl} download className="text-[13px] underline text-textItemBlur hover:text-newTextColor">
            {t('autoedit_download', 'Download')}
          </a>
          {r.postiz ? (
            <div className="text-green-400 text-[13px]">
              ✓{' '}
              {r.postiz.postGroup
                ? t('autoedit_in_media_draft', 'In Media, with a draft post — schedule it from the calendar.')
                : t('autoedit_in_media', 'In Media.')}
            </div>
          ) : (
            <div className="flex flex-col gap-[8px]">
              {channels && channels.filter((c) => !c.disabled).length ? (
                <>
                  <div className="text-[13px] text-textItemBlur">
                    {t('autoedit_draft_on', 'Also create a draft post on (optional):')}
                  </div>
                  {channels
                    .filter((c) => !c.disabled)
                    .map((c) => (
                      <label key={c.id} className="flex items-center gap-[6px] text-[14px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={picked.includes(c.id)}
                          onChange={(e) =>
                            setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))
                          }
                        />
                        {c.name} ({c.identifier})
                      </label>
                    ))}
                  {picked.length ? (
                    <textarea
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={t('autoedit_post_text', 'Post text')}
                      className="min-h-[70px] rounded-[8px] p-[10px] bg-input text-inputText border border-newTableBorder outline-none"
                    />
                  ) : null}
                </>
              ) : null}
              <div>
                <button className={primary} disabled={sending} onClick={toPostiz}>
                  {t('autoedit_send_to_media', 'Add to Media')}
                </button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
