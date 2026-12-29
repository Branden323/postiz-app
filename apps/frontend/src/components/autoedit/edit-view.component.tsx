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
  formatShort,
  formatTime,
  isBusy,
  Job,
  RenderRecord,
  Sentence,
  useAutoEdit,
  PreviewData,
} from './autoedit.api';
import { BotActivityButton } from './bots.component';
import { button, card, Disclosure, Icon, primary } from './ui';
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

  if (error) return <div className="text-red-500">{String((error as Error).message)}</div>;
  if (!job) return <div className="text-textItemBlur">{t('loading', 'Loading…')}</div>;

  const footage = job.sources.reduce((sum, source) => sum + source.durationMs, 0);
  const title =
    job.sources.length > 1
      ? `${job.sources[0].name} +${job.sources.length - 1}`
      : job.sources[0]?.name || job.id;

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="flex flex-wrap items-center gap-x-[14px] gap-y-[8px] min-h-[34px]">
        <h2 className="text-[20px] font-[600] truncate min-w-0" title={title}>
          {title}
        </h2>
        <Status job={job} />
        <span className="flex-1" />
        <BotActivityButton id={job.id} />
      </div>
      {job.status !== 'ready' || !job.edit ? (
        <section className={clsx(card, 'p-[18px]')}>
          <div role="status" className="py-6 text-center">
            {job.status === 'failed' ? (
              <>
                <h2 className="font-semibold">{t('autoedit_failed', 'The analysis failed — start a new edit.')}</h2>
                <p className="break-words text-red-400">{job.error}</p>
              </>
            ) : (
              <>
                <h2 className="font-semibold">{job.status === 'queued'
                  ? t('autoedit_queued_help', 'Waiting for analysis')
                  : t('autoedit_analysis_title', 'Analyzing your footage')}</h2>
                <progress aria-label={t('autoedit_analyzing', 'Analyzing')} className="my-3 w-full max-w-[360px] accent-[#612BD3]" />
                <p className="text-[13px] text-textItemBlur">{job.progress}</p>
                {footage > 0 && <p className="text-[13px] text-textItemBlur">
                  {t('autoedit_estimate', 'Estimated analysis time')} · ~{formatTime(footage / 2)}
                </p>}
              </>
            )}
          </div>
          {job.sources.map((source, i) => (
            <div key={i} className="flex gap-3 border-t border-newTableBorder py-3 text-[14px]">
              <span>{i + 1}</span><span className="flex-1 truncate">{source.name}</span>
              <span>{formatTime(source.durationMs)}</span>
            </div>
          ))}
        </section>
      ) : (
        // Preview | Review & render, with the supporting cards under the preview.
        // Narrow screens: one column, in the order preview → render → the rest.
        <div className="grid grid-cols-[minmax(0,1fr)_320px] maxMedia:grid-cols-[minmax(0,1fr)_290px] [@media(max-width:1180px)]:!grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] [@media(max-width:1180px)]:grid-rows-none gap-[16px] items-start">
          <Editing job={job} send={send} form={form} />
          <div className="col-start-2 row-start-1 row-span-2 [@media(max-width:1180px)]:col-start-1 [@media(max-width:1180px)]:row-start-2 [@media(max-width:1180px)]:row-span-1 flex flex-col gap-[16px] min-w-0">
            <RenderForm send={send} form={form} setForm={setForm} jobId={job.id} />
            <Renders job={job} send={send} />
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
      ? t('autoedit_failed_short', 'Failed')
      : `${job.status === 'queued' ? t('autoedit_waiting', 'Waiting') : t('autoedit_analyzing', 'Analyzing')}`;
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

  const [filter, setFilter] = useState('all');
  const visible = useMemo(() => {
    if (filter === 'all') return job.sentences;
    const ids = filter === 'cut' ? removed : new Set(retakes);
    return job.sentences.filter((sentence) => ids.has(sentence.id));
  }, [filter, job.sentences, removed, retakes]);
  const src = job.sources[source]?.url || undefined;

  const cutMs = edit.sourceDurationMs - edit.durationMs;
  const totalMs = previewData?.durationMs ?? edit.durationMs;

  return (
    <>
      <div className={clsx(card, 'col-start-1 row-start-1 min-w-0 overflow-hidden')}>
        <div className="p-[18px] flex flex-col gap-[14px]">
          <div className="flex flex-wrap items-center gap-[6px]">
            {(['final', 'source'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={tab === k}
                onClick={() => {
                  if (k === 'final') {
                    video.current?.pause();
                    stopPreview();
                  } else playerRef.current?.pause();
                  setTab(k);
                }}
                className={clsx(
                  'h-[32px] px-[12px] rounded-[8px] text-[13px] whitespace-nowrap',
                  tab === k ? 'bg-btnSimple font-[600]' : 'text-textItemBlur hover:bg-boxHover'
                )}
              >
                {k === 'final' ? t('autoedit_final_preview', 'Final video') : t('autoedit_source_clips', 'Source clips')}
              </button>
            ))}
            <span className="flex-1" />
            {tab === 'final' && previewData ? (
              <span
                className="text-[12px] text-textItemBlur"
                title={t('autoedit_preview_note', 'preview — loudness is applied when rendering')}
              >
                {previewData.width}×{previewData.height}
              </span>
            ) : null}
            {tab === 'source' ? (
              <button
                className={button}
                onClick={() => {
                  if (previewing) {
                    video.current?.pause();
                    stopPreview();
                  } else {
                    startPreview();
                  }
                }}
              >
                {previewing ? t('autoedit_stop', 'Stop') : t('autoedit_preview_cut', 'Preview cut')}
              </button>
            ) : null}
          </div>
          {tab === 'final' ? (
            previewData ? (
              <div className="flex flex-col gap-[12px]">
                <div className="flex justify-center rounded-[10px] bg-newBgColor p-[10px]">
                  <PreviewPlayer
                    playerRef={playerRef}
                    onFrame={onFrame}
                    data={previewData}
                    fit={form.fit}
                    showCaptions={form.captions}
                    captionOverrides={{ position: form.position, highlightColor: form.highlightColor, uppercase: form.uppercase }}
                  />
                </div>
                <div className="flex items-baseline gap-[6px] tabular-nums">
                  <span className="text-[18px] font-[700]">{formatShort(currentMs)}</span>
                  <span className="text-[14px] text-textItemBlur">/ {formatShort(totalMs)}</span>
                  <span className="flex-1" />
                  {cutMs >= 500 ? (
                    <span className="text-[14px] font-[600]">−{Math.round(cutMs / 1000)}s</span>
                  ) : null}
                </div>
                <Timeline data={previewData} currentMs={currentMs} onSeek={(ms) => seekFinal(ms)} />
              </div>
            ) : (
              <div className="w-full aspect-video bg-newBgColor rounded-[10px] flex items-center justify-center text-textItemBlur text-[13px]">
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
            className={clsx('w-full max-h-[460px] bg-black rounded-[10px]', tab !== 'source' && 'hidden')}
          />
        </div>
        <Disclosure
          className="border-t border-newTableBorder"
          title={
            cutMs >= 500
              ? `${Math.round(cutMs / 1000)}s ${t('autoedit_removed', 'removed')}`
              : t('autoedit_nothing_removed', 'Nothing removed')
          }
          hint={`${formatShort(edit.sourceDurationMs)} → ${formatShort(edit.durationMs)}`}
        >
          <dl className="grid grid-cols-[1fr_auto] gap-y-[6px] text-[13px]">
            {(
              [
                [t('autoedit_pauses_shortened', 'Pauses shortened'), `−${formatTime(edit.removed.pausesMs)}`],
                [t('autoedit_fillers_cut', 'Filler words cut'), edit.removed.fillers],
                [t('autoedit_sentences_cut', 'Sentences cut'), edit.removed.sentences.length],
                [t('autoedit_other_cuts', 'Other parts cut'), `−${formatTime(edit.removed.manualMs)}`],
                [t('autoedit_pieces_left', 'Pieces in the final video'), edit.segments.length],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-textItemBlur">{label}</dt>
                <dd className="text-end tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Disclosure>
        <Disclosure
          className="border-t border-newTableBorder"
          title={t('autoedit_adjust_cuts', 'Adjust cuts')}
          hint={
            retakes.some((r) => !removed.has(r))
              ? `${t('autoedit_likely_retakes', 'Likely retakes')}: ${retakes.filter((r) => !removed.has(r)).length}`
              : undefined
          }
        >
          <div className="flex flex-col gap-[14px]">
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
              className="accent-[var(--new-btn-primary)]"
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
        </Disclosure>
      </div>

      <div className="col-start-1 row-start-2 [@media(max-width:1180px)]:row-start-3 flex flex-col gap-[16px] min-w-0">
      {job.settings && job.settings.length ? (
        <div className={clsx(card, 'overflow-hidden')}>
          <Disclosure title={t('autoedit_bot_settings', 'Bot settings')} hint={job.settings.join(' · ')}>
            <div className="text-[13px] text-textItemBlur mb-[8px]">
              {t('autoedit_bot_settings_help', 'Effects, text and audio set by your bots. Used in every render.')}
            </div>
            <ul className="text-[13px] flex flex-col gap-[4px]">
              {job.settings.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Disclosure>
        </div>
      ) : null}
      <div className={clsx(card, 'p-[18px]')}>
        <div className="text-[15px] font-[600]">{t('autoedit_transcript', 'Transcript')}</div>
        <div className="text-[13px] text-textItemBlur mb-[10px]">
          {t('autoedit_transcript_help', 'Untick sentences to cut them (slow parts, retakes, off-topic). Click a line to hear it.')}
        </div>
        {job.sentences.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {[
              ['all', t('autoedit_all', 'All'), job.sentences.length],
              ['cut', t('autoedit_cut', 'Cut'), removed.size],
              ['retakes', t('autoedit_retakes', 'Retakes'), retakes.length],
            ].map(([key, label, count]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(String(key))}
                className={clsx(button, filter === key && 'ring-1 ring-[#612BD3]')}>
                {label} ({count})
              </button>
            ))}
          </div>
        )}
        {!visible.length && job.sentences.length > 0 && <small>{t('autoedit_filter_empty', 'No matching sentences')}</small>}
        {job.sentences.length === 0 ? (
          <div className="text-textItemBlur">
            {t('autoedit_no_speech', 'No speech found — pauses are still cut by loudness.')}
          </div>
        ) : null}
        <div className="flex flex-col gap-[2px] max-h-[60vh] overflow-y-auto pe-[4px]">
          {visible.map((s, i) => {
            const cut = removed.has(s.id);
            const newSource = job.sources.length > 1 && (i === 0 || visible[i - 1].source !== s.source);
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
                    'grid grid-cols-[20px_34px_92px_minmax(0,1fr)] mobile:grid-cols-[20px_1fr] min-h-[48px] gap-[8px] items-start px-[8px] py-[7px] rounded-[8px] cursor-pointer text-[14px]',
                    playing === s.id || liveSentence === s.id ? 'bg-[#612BD3]/20' : 'hover:bg-boxHover'
                  )}
                >
                  <input
                    type="checkbox"
                    aria-label={`${t('autoedit_keep', 'Keep sentence')} ${s.id}`}
                    checked={!cut}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => {
                      const next = new Set(removed);
                      cut ? next.delete(s.id) : next.add(s.id);
                      saveRemoved(next, 500);
                    }}
                    className="mt-[3px] accent-[var(--new-btn-primary)]"
                  />
                  <span className="mobile:hidden text-textItemBlur">#{s.id}</span>
                  <span className="text-[12px] text-textItemBlur pt-[2px]">
                    {formatTime(s.startMs)}–{formatTime(s.endMs)}
                  </span>
                  <button
                    className={clsx('mobile:col-start-2 break-words text-start', cut && 'line-through opacity-60')}
                    onClick={(event) => {
                      event.stopPropagation();
                      playSentence(s);
                    }}
                  >
                    {s.text}
                    {s.flags.map((f) => (
                      <span
                        key={f}
                        className={clsx(
                          'ms-[6px] text-[11px] px-[7px] py-[1px] rounded-full',
                          f.startsWith('retake-of-') ? 'bg-red-500/20 text-red-500' : 'bg-yellow-500/20 text-yellow-600'
                        )}
                      >
                        {f.startsWith('retake-of-') ? `${t('autoedit_retake_of', 'retake of')} #${f.slice(10)}` : f}
                      </span>
                    ))}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </>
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
  <div className="flex rounded-[8px] border border-newTableBorder overflow-hidden">
    {options.map(([v, label]) => (
      <button
        key={v}
        aria-pressed={v === value}
        onClick={() => onChange(v)}
        className={clsx(
          'flex-1 px-[4px] h-[34px] text-[12px] whitespace-nowrap border-e border-newTableBorder last:border-e-0',
          v === value ? 'bg-btnPrimary text-white font-[600]' : 'bg-btnSimple hover:bg-boxHover'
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

  const label = 'text-[13px] text-textItemBlur';
  return (
    <div className={clsx(card, 'p-[18px] flex flex-col gap-[14px]')}>
      <div className="text-[15px] font-[600]">{t('autoedit_review_render', 'Review & render')}</div>
      <div className="flex flex-col gap-[6px]">
        <div className={label}>{t('autoedit_format', 'Format')}</div>
        <Segmented
          value={aspect}
          onChange={setAspect}
          options={[
            ['9:16', '9:16'],
            ['1:1', '1:1'],
            ['4:5', '4:5'],
            ['16:9', '16:9'],
            ['original', t('autoedit_original', 'Original')],
          ]}
        />
      </div>
      <div className="flex flex-col gap-[6px]">
        <div className={label} title={t('autoedit_fit_help', "If the picture doesn't match the format")}>
          {t('autoedit_fit', 'Fit')}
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
      <label className="flex items-center justify-between gap-[8px] text-[14px] cursor-pointer border-t border-newTableBorder pt-[14px]">
        {t('autoedit_captions_title', 'Captions')}
        <input
          type="checkbox"
          checked={captions}
          onChange={(e) => setCaptions(e.target.checked)}
          className="w-[16px] h-[16px] accent-[var(--new-btn-primary)]"
        />
      </label>
      {captions ? (
        <>
          <div className="flex flex-col gap-[6px]">
            <div className={label}>{t('autoedit_position', 'Position')}</div>
            <Segmented
              value={position}
              onChange={setPosition}
              options={[
                ['top', t('autoedit_top', 'Top')],
                ['middle', t('autoedit_middle', 'Middle')],
                ['bottom', t('autoedit_bottom', 'Bottom')],
              ]}
            />
          </div>
          <label className={clsx(label, 'flex items-center justify-between cursor-pointer')}>
            {t('autoedit_highlight_color', 'Highlight color')}
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-[36px] h-[28px] bg-transparent cursor-pointer" />
          </label>
          <label className={clsx(label, 'flex items-center justify-between cursor-pointer')}>
            {t('autoedit_all_caps', 'All caps')}
            <input
              type="checkbox"
              checked={uppercase}
              onChange={(e) => setUppercase(e.target.checked)}
              className="w-[16px] h-[16px] accent-[var(--new-btn-primary)]"
            />
          </label>
        </>
      ) : null}
      <button className={clsx(primary, 'w-full')} disabled={busy} onClick={render}>
        {t('autoedit_render_video', 'Render video')}
      </button>
    </div>
  );
};

/** Renders as short rows, newest first; one opens at a time. */
const Renders: FC<{ job: Job; send: Send }> = ({ job, send }) => {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  // a render that finishes while you are here opens itself: watching it is the next step
  const seen = useRef<Record<string, RenderRecord['status']>>({});
  useEffect(() => {
    for (const r of job.renders) {
      const before = seen.current[r.id];
      if (r.status === 'done' && (before === 'queued' || before === 'rendering')) setOpenId(r.id);
      seen.current[r.id] = r.status;
    }
  }, [job.renders]);

  if (!job.renders.length) return null;
  return (
    <div className={clsx(card, 'overflow-hidden')}>
      <div className="px-[18px] pt-[16px] pb-[8px] text-[15px] font-[600]">
        {t('autoedit_previous_renders', 'Previous renders')}
      </div>
      {job.renders
        .map((r, i) => (
          <RenderRow
            key={r.id}
            render={r}
            version={i + 1}
            send={send}
            open={openId === r.id}
            onToggle={() => setOpenId(openId === r.id ? null : r.id)}
          />
        ))
        .reverse()}
    </div>
  );
};

const RenderRow: FC<{ render: RenderRecord; version: number; send: Send; open: boolean; onToggle: () => void }> = ({
  render: r,
  version,
  send,
  open,
  onToggle,
}) => {
  const t = useT();
  const api = useAutoEdit();
  const toaster = useToaster();
  const { data: channels } = useSWR<Channel[]>(open && r.status === 'done' && !r.postiz ? 'autoedit-channels' : null, () =>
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

  const busy = r.status === 'queued' || r.status === 'rendering';
  const canOpen = r.status === 'done' && !!r.previewUrl;

  return (
    <div className="border-t border-newTableBorder">
      <button
        type="button"
        disabled={!canOpen}
        aria-expanded={canOpen ? open : undefined}
        onClick={onToggle}
        className="w-full min-h-[48px] px-[18px] py-[8px] flex items-center gap-[10px] text-start text-[13px] enabled:hover:bg-boxHover"
      >
        <span className={clsx('w-[8px] h-[8px] rounded-full shrink-0', dot)} />
        <span className="flex-1 min-w-0">
          <span className="block truncate font-[600] text-[14px]">
            v{version}
            {r.durationMs ? ` · ${formatShort(r.durationMs)}` : ''}
            {r.kind === 'clip' ? ` · ${r.label || t('autoedit_clip_render', 'Clip')}` : ''}
          </span>
          <span className="block truncate text-[12px] text-textItemBlur">
            {r.aspect}
            {r.captions ? ` · ${t('autoedit_captions', 'captions')}` : ''}
            {r.postiz ? ` · ${t('autoedit_in_media_short', 'in Media')}` : ''}
          </span>
        </span>
        {canOpen ? (
          <Icon name="chevron" className={clsx('text-textItemBlur transition-transform', open && 'rotate-90')} />
        ) : (
          <span className="text-textItemBlur">
            {r.status === 'failed'
              ? t('autoedit_failed_short', 'Failed')
              : r.status === 'queued'
              ? t('autoedit_waiting', 'Waiting')
              : `${r.progress}%`}
          </span>
        )}
      </button>
      {r.status === 'failed' ? <div className="px-[18px] pb-[14px] text-red-500 text-[13px]">{r.error}</div> : null}
      {busy ? (
        <div className="mx-[18px] mb-[14px] h-[6px] rounded-full bg-btnSimple overflow-hidden">
          <div className="h-full bg-btnPrimary transition-all" style={{ width: `${r.progress}%` }} />
        </div>
      ) : null}
      {open && canOpen ? (
        <div className="px-[18px] pt-[4px] pb-[18px] flex flex-col gap-[10px]">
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
            <div className="text-green-600 text-[13px] flex items-center gap-[6px]">
              <Icon name="check" />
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
                          className="accent-[var(--new-btn-primary)]"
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
        </div>
      ) : null}
    </div>
  );
};
