'use client';

// AutoEdit (fork addition, see AUTOEDIT.md): the Editor page.
//   /editor               → pick clips for a new edit
//   /editor?video=<id>    → same, with that Postiz media preselected (Media page "Edit")
//   /editor?edit=<id>     → an edit: transcript, cuts, renders
import { FC, useCallback, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { EditSummary, formatShort, useAutoEdit } from './autoedit.api';
import { NewEdit } from './new-edit.component';
import { EditView } from './edit-view.component';
import { BotStatus } from './bots.component';
import { Icon } from './ui';

/** Several clips are named after the first one, so edits can be told apart. */
const editName = (e: EditSummary) =>
  e.names.length > 1 ? `${e.names[0]} +${e.names.length - 1}` : e.names[0] || e.id;

const EditThumb: FC<{ url?: string | null }> = ({ url }) => (
  <span className="relative w-[56px] h-[42px] rounded-[6px] overflow-hidden bg-btnSimple text-textItemBlur flex items-center justify-center shrink-0">
    <Icon name="film" size={18} />
    {url ? (
      <video
        src={`${url}#t=0.5`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />
    ) : null}
  </span>
);

export const EditorComponent: FC = () => {
  const t = useT();
  const api = useAutoEdit();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const editId = params.get('edit');
  const videoId = params.get('video');

  const { data: edits, mutate: reloadEdits, error } = useSWR<EditSummary[]>(
    'autoedit-edits',
    () => api<EditSummary[]>('/edits'),
    { refreshInterval: 10000 }
  );

  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = (edits || []).filter((e) => !needle || e.names.some((n) => n.toLowerCase().includes(needle)));

  const open = useCallback(
    (id: string | null) => router.push(id ? `${pathname}?edit=${id}` : pathname),
    [router, pathname]
  );

  return (
    <div className="flex flex-1 gap-[20px] mobile:flex-col min-h-0">
      {/* on phones an open edit takes the whole screen; "All edits" goes back */}
      <div
        className={clsx(
          'w-[250px] mobile:w-full shrink-0 flex flex-col gap-[12px]',
          editId && 'mobile:hidden'
        )}
      >
        <button
          onClick={() => open(null)}
          className="h-[40px] shrink-0 rounded-[8px] bg-btnPrimary text-white font-[600] hover:opacity-90"
        >
          + {t('autoedit_new_edit', 'New edit')}
        </button>
        <BotStatus />
        <label className="h-[38px] shrink-0 flex items-center gap-[8px] px-[10px] rounded-[8px] bg-input border border-newTableBorder text-textItemBlur focus-within:border-btnPrimary">
          <Icon name="search" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('autoedit_search_edits', 'Search edits')}
            aria-label={t('autoedit_search_edits', 'Search edits')}
            className="flex-1 min-w-0 bg-transparent text-[13px] text-newTextColor outline-none"
          />
        </label>
        {error ? (
          <div className="text-red-500 text-[13px]">{String(error.message || error)}</div>
        ) : null}
        <div className="flex flex-col gap-[4px]">
          {shown.map((e) => (
            <button
              key={e.id}
              onClick={() => open(e.id)}
              aria-current={e.id === editId ? 'page' : undefined}
              className={clsx(
                'text-start rounded-[8px] p-[8px] border flex items-center gap-[10px] transition-colors',
                e.id === editId
                  ? 'border-btnPrimary bg-[#612BD3]/20'
                  : 'border-transparent hover:bg-boxHover'
              )}
            >
              <EditThumb url={e.thumbVideoUrl} />
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-[5px] text-[13px] font-[600]">
                  <span className="truncate" title={e.names.join('\n')}>
                    {editName(e)}
                  </span>
                  {e.createdBy ? (
                    <span title={`${t('autoedit_started_by', 'Started by')} ${e.createdBy}`} className="text-textItemBlur">
                      <Icon name="bot" size={13} />
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[12px] text-textItemBlur">
                  {e.status === 'ready'
                    ? `${formatShort(e.sourceDurationMs)} → ${formatShort(e.durationMs)}`
                    : e.status === 'failed'
                    ? t('autoedit_failed_short', 'Failed')
                    : e.status === 'queued'
                    ? t('autoedit_waiting', 'Waiting')
                    : t('autoedit_analyzing', 'Analyzing')}
                  {' · '}
                  {new Date(e.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </span>
            </button>
          ))}
          {edits && shown.length === 0 ? (
            <div className="text-[13px] text-textItemBlur px-[8px]">
              {needle
                ? t('autoedit_no_match', 'No edits match your search.')
                : t('autoedit_no_edits', 'No edits yet.')}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex-1 min-w-0">
        {editId ? (
          <button
            onClick={() => open(null)}
            className="hidden mobile:flex items-center gap-[4px] mb-[12px] text-[14px] text-textItemBlur"
          >
            <Icon name="back" />
            {t('autoedit_all_edits', 'All edits')}
          </button>
        ) : null}
        {editId ? (
          <EditView key={editId} id={editId} onChanged={() => reloadEdits()} />
        ) : (
          <NewEdit
            key={videoId || 'new'}
            preselect={videoId}
            onStarted={(id) => {
              reloadEdits();
              open(id);
            }}
          />
        )}
      </div>
    </div>
  );
};
