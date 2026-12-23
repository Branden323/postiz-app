'use client';

// AutoEdit (fork addition): pick clips from the media library, in playing order.
import { FC, useEffect, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { formatTime, Job, LibraryVideo, useAutoEdit } from './autoedit.api';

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
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: videos, error, isLoading } = useSWR<LibraryVideo[]>(
    ['autoedit-library', query],
    () => api<LibraryVideo[]>(`/library${query ? `?search=${encodeURIComponent(query)}` : ''}`)
  );

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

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

  return (
    <div className="flex flex-col gap-[16px]">
      <div>
        <div className="text-[20px] font-[600]">{t('autoedit_new_edit', 'New edit')}</div>
        <div className="text-[14px] text-textItemBlur">
          {t(
            'autoedit_new_edit_help',
            'Pick one long take or several short clips. They are merged in the order you click them; then pauses, filler words and the sentences you untick are cut.'
          )}
        </div>
      </div>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('search_by_file_name', 'Search by file name')}
        className="h-[40px] max-w-[360px] rounded-[8px] px-[12px] bg-input text-inputText border border-newTableBorder outline-none"
      />
      {error ? <div className="text-red-400">{String((error as Error).message)}</div> : null}
      {isLoading ? (
        <div className="text-textItemBlur">{t('autoedit_loading_library', 'Loading the media library…')}</div>
      ) : null}
      {videos && videos.length === 0 ? (
        <div className="text-textItemBlur py-[40px] text-center">
          {t('autoedit_no_videos', 'No videos in the media library yet — upload your raw clips in Media first.')}
        </div>
      ) : null}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-[12px]">
        {(videos || []).map((v) => {
          const index = selected.indexOf(v.id);
          return (
            <button
              key={v.id}
              onClick={() => toggle(v.id)}
              className={clsx(
                'relative text-start rounded-[8px] overflow-hidden border-2 bg-btnSimple transition-colors',
                index >= 0 ? 'border-btnPrimary' : 'border-transparent hover:border-newTableBorder'
              )}
            >
              <video
                src={`${v.url}#t=0.5`}
                preload="metadata"
                muted
                playsInline
                className="w-full aspect-[16/10] object-cover bg-black pointer-events-none"
              />
              {index >= 0 ? (
                <span className="absolute top-[8px] start-[8px] min-w-[26px] h-[26px] px-[6px] rounded-full bg-btnPrimary text-white font-[700] flex items-center justify-center">
                  {index + 1}
                </span>
              ) : null}
              <div className="px-[10px] py-[8px] text-[12px]">
                <div className="truncate">{v.name}</div>
                <div className="text-textItemBlur">
                  {v.durationMs === null
                    ? t('autoedit_unreadable', 'unreadable')
                    : `${formatTime(v.durationMs)} · ${v.width}×${v.height}${
                        v.hasAudio ? '' : ` · ${t('autoedit_no_audio', 'no audio')}`
                      }`}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="sticky bottom-0 flex items-center gap-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner px-[16px] py-[12px]">
        <div className="flex-1 text-[14px] text-textItemBlur">
          {selected.length
            ? `${selected.length} ${t('autoedit_selected', 'selected — click again to remove')}`
            : t('autoedit_click_order', 'Click videos in the order they should play.')}
        </div>
        <button
          disabled={!selected.length || starting}
          onClick={start}
          className="h-[40px] px-[18px] rounded-[8px] bg-btnPrimary text-white font-[600] disabled:opacity-50"
        >
          {selected.length > 1
            ? `${t('autoedit_merge_edit', 'Merge & edit')} (${selected.length})`
            : t('autoedit_start_edit', 'Start edit')}
        </button>
      </div>
    </div>
  );
};
