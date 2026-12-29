'use client';

// AutoEdit (fork addition): pick clips from the media library, in playing order.
import { FC, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { formatShort, formatSize, Job, LibraryVideo, useAutoEdit } from './autoedit.api';
import { Icon, primary } from './ui';

/** The AutoEdit service's limit for one edit. */
const MAX_CLIPS = 20;

type Sort = 'newest' | 'oldest' | 'name' | 'longest' | 'shortest';
const SORTS: Record<Sort, (a: LibraryVideo, b: LibraryVideo) => number> = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  longest: (a, b) => (b.durationMs ?? -1) - (a.durationMs ?? -1),
  // unreadable files (no length) go last
  shortest: (a, b) => (a.durationMs ?? Number.MAX_VALUE) - (b.durationMs ?? Number.MAX_VALUE),
};

const Order: FC<{ n: number; className?: string }> = ({ n, className }) => (
  <span
    className={clsx(
      'rounded-full bg-btnPrimary text-white font-[700] flex items-center justify-center shrink-0',
      className
    )}
  >
    {n}
  </span>
);

export const NewEdit: FC<{ preselect: string | null; onStarted: (id: string) => void }> = ({
  preselect,
  onStarted,
}) => {
  const t = useT();
  const api = useAutoEdit();
  const toaster = useToaster();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>(preselect ? [preselect] : []);
  const [known, setKnown] = useState<Record<string, LibraryVideo>>({});
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: videos, error, isLoading, mutate } = useSWR<LibraryVideo[]>(
    ['autoedit-library', query],
    () => api<LibraryVideo[]>(`/library${query ? `?search=${encodeURIComponent(query)}` : ''}`)
  );

  useEffect(() => {
    if (videos?.length) setKnown((previous) => ({
      ...previous, ...Object.fromEntries(videos.map((v) => [v.id, v])),
    }));
  }, [videos]);

  const [sort, setSort] = useState<Sort>('newest');
  const sorted = useMemo(() => [...(videos || [])].sort(SORTS[sort]), [videos, sort]);

  const toggle = (id: string) => {
    if (starting) return;
    if (!selected.includes(id) && selected.length >= MAX_CLIPS) {
      toaster.show(t('autoedit_max_clips', 'You can merge up to 20 videos in one edit'), 'warning');
      return;
    }
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  /** Swap a selected video with its neighbour. */
  const move = (from: number, to: number) => {
    if (starting || to < 0 || to >= selected.length) return;
    setSelected((s) => {
      const next = [...s];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };
  const nameOf = (id: string) => known[id]?.name.replace(/\.[a-z0-9]{2,4}$/i, '') || t('autoedit_clip', 'Clip');

  const start = async () => {
    setStarting(true);
    try {
      const job = await api<Job>('/edits', { videoIds: selected });
      toaster.show(t('autoedit_started', 'Edit started — analyzing the footage'), 'success');
      onStarted(job.id);
    } catch (err) {
      toaster.show((err as Error).message, 'warning');
      setStarting(false);
    }
  };

  const header = (
    <div>
      <h2 className="text-[20px] font-[600]">{t('autoedit_new_edit', 'New edit')}</h2>
      <div className="text-[14px] text-textItemBlur">
        {t('autoedit_pick_order', 'Choose videos in the order you want them to play.')}
      </div>
    </div>
  );

  if (videos && videos.length === 0 && !query && !search && !selected.length) {
    return (
      <div className="flex flex-col gap-[16px]">
        {header}
        <div className="py-[80px] flex flex-col items-center text-center">
          <Icon name="film" size={40} className="text-textItemBlur" />
          <div className="mt-[16px] text-[16px] font-[600]">{t('autoedit_no_videos_title', 'No videos in Media yet')}</div>
          <div className="mt-[4px] mb-[20px] text-[14px] text-textItemBlur">
            {t('autoedit_no_videos_help', 'Upload a video to start your first edit.')}
          </div>
          <Link href="/media" className={clsx(primary, 'flex items-center')}>
            {t('autoedit_open_media', 'Open Media')}
          </Link>
        </div>
      </div>
    );
  }

  const field = 'h-[40px] rounded-[8px] px-[12px] bg-input text-[14px] text-newTextColor border border-newTableBorder outline-none focus:border-btnPrimary';
  const small =
    'w-[26px] h-[28px] flex items-center justify-center rounded-[6px] text-textItemBlur hover:text-newTextColor hover:bg-boxHover aria-disabled:opacity-30 aria-disabled:pointer-events-none';

  return (
    <div className="flex flex-col gap-[16px]">
      {header}
      <div className="flex gap-[10px]">
        <input
          aria-label={t('search_by_file_name', 'Search by file name')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search_by_file_name', 'Search by file name')}
          className={clsx(field, 'flex-1 min-w-0 max-w-[420px]')}
        />
        <span className="flex-1 mobile:hidden" />
        <select
          aria-label={t('autoedit_sort', 'Sort videos')}
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className={clsx(field, 'cursor-pointer')}
        >
          <option value="newest">{t('autoedit_sort_newest', 'Newest')}</option>
          <option value="oldest">{t('autoedit_sort_oldest', 'Oldest')}</option>
          <option value="name">{t('autoedit_sort_name', 'Name')}</option>
          <option value="longest">{t('autoedit_sort_longest', 'Longest')}</option>
          <option value="shortest">{t('autoedit_sort_shortest', 'Shortest')}</option>
        </select>
      </div>
      {error ? (
        <div className="text-red-500 text-[14px]">
          {String((error as Error).message)}{' '}
          <button className="underline" onClick={() => mutate()}>
            {t('autoedit_retry', 'Try again')}
          </button>
        </div>
      ) : null}
      {isLoading ? (
        <div className="text-textItemBlur">{t('autoedit_loading_library', 'Loading the media library…')}</div>
      ) : null}
      {videos && videos.length === 0 ? (
        <div className="text-textItemBlur py-[40px] text-center">
          {t('autoedit_no_results', 'No matching videos. Try another filename.')}
        </div>
      ) : null}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] mobile:grid-cols-2 gap-[16px]">
        {sorted.map((v) => {
          const index = selected.indexOf(v.id);
          const unreadable = v.durationMs === null;
          return (
            <button key={v.id} aria-pressed={index >= 0} onClick={() => toggle(v.id)} className="group min-w-0 text-start">
              <span
                className={clsx(
                  'relative block aspect-video rounded-[8px] overflow-hidden border-2 bg-black transition-colors',
                  index >= 0 ? 'border-btnPrimary' : 'border-newTableBorder group-hover:border-textItemBlur'
                )}
              >
                <video
                  src={`${v.url}#t=0.5`}
                  preload="metadata"
                  muted
                  playsInline
                  tabIndex={-1}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
                {index >= 0 ? <Order n={index + 1} className="absolute top-[8px] start-[8px] w-[26px] h-[26px] text-[14px]" /> : null}
                {unreadable ? null : (
                  <span className="absolute bottom-[6px] end-[6px] rounded-[4px] bg-black/70 px-[6px] py-[1px] text-[12px] text-white tabular-nums">
                    {formatShort(v.durationMs)}
                  </span>
                )}
              </span>
              <span className="mt-[8px] block truncate text-[14px] font-[500]" title={v.name}>
                {v.name}
              </span>
              <span className="flex items-center gap-[5px] text-[12px] text-textItemBlur">
                {v.sizeBytes ? formatSize(v.sizeBytes) : null}
                {unreadable || v.hasAudio === false ? (
                  <>
                    {v.sizeBytes ? <span>·</span> : null}
                    {unreadable ? (
                      t('autoedit_unreadable_file', "Can't be read")
                    ) : (
                      <>
                        <Icon name="mute" size={13} />
                        {t('autoedit_no_audio_label', 'No audio')}
                      </>
                    )}
                  </>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      <div className="sticky bottom-[12px] z-[100] flex flex-wrap items-center gap-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner shadow-menu px-[16px] py-[12px]">
        <div className="flex-1 min-w-0 mobile:basis-full text-[14px]">
          {selected.length ? (
            <>
              <div>
                <strong>
                  {selected.length} {t('autoedit_selection_count', 'selected')}
                </strong>
                {selected.every((id) => known[id]?.durationMs != null)
                  ? ` · ${formatShort(selected.reduce((sum, id) => sum + known[id].durationMs, 0))}`
                  : ''}
              </div>
              <ol className="flex items-center gap-[6px] overflow-x-auto mt-[8px]">
                {selected.map((id, i) => (
                  <li key={id} className="flex items-center gap-[6px] shrink-0">
                    {i ? <span className="text-textItemBlur">→</span> : null}
                    <span className="flex items-center rounded-[8px] bg-btnSimple p-[3px] text-[13px]">
                      {selected.length > 1 ? (
                        <button
                          aria-label={`${t('autoedit_move_earlier', 'Move earlier')}: ${nameOf(id)}`}
                          aria-disabled={i === 0}
                          onClick={() => move(i, i - 1)}
                          className={small}
                        >
                          <Icon name="back" size={14} />
                        </button>
                      ) : null}
                      <Order n={i + 1} className="w-[20px] h-[20px] text-[11px] mx-[3px]" />
                      <span className="max-w-[140px] truncate px-[3px]" title={known[id]?.name}>
                        {nameOf(id)}
                      </span>
                      {selected.length > 1 ? (
                        <button
                          aria-label={`${t('autoedit_move_later', 'Move later')}: ${nameOf(id)}`}
                          aria-disabled={i === selected.length - 1}
                          onClick={() => move(i, i + 1)}
                          className={small}
                        >
                          <Icon name="chevron" size={14} />
                        </button>
                      ) : null}
                      <button
                        aria-label={`${t('autoedit_remove_selection', 'Remove from selection')}: ${nameOf(id)}`}
                        onClick={() => toggle(id)}
                        className={small}
                      >
                        <Icon name="close" size={13} />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <span className="text-textItemBlur">{t('autoedit_none_selected', 'No videos selected')}</span>
          )}
        </div>
        <button disabled={!selected.length || starting} onClick={start} className={clsx(primary, 'shrink-0 mobile:w-full')}>
          {selected.length > 1
            ? `${t('autoedit_merge_edit', 'Merge & edit')} (${selected.length})`
            : t('autoedit_start_edit', 'Start edit')}
        </button>
      </div>
    </div>
  );
};
