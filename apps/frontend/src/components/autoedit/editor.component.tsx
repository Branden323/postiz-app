'use client';

// AutoEdit (fork addition, see AUTOEDIT.md): the Editor page.
//   /editor               → pick clips for a new edit
//   /editor?video=<id>    → same, with that Postiz media preselected (Media page "Edit")
//   /editor?edit=<id>     → an edit: transcript, cuts, renders
import { FC, useCallback } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { EditSummary, formatTime, useAutoEdit } from './autoedit.api';
import { NewEdit } from './new-edit.component';
import { EditView } from './edit-view.component';
import { BotStatus } from './bots.component';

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

  const open = useCallback(
    (id: string | null) => router.push(id ? `${pathname}?edit=${id}` : pathname),
    [router, pathname]
  );

  return (
    <div className="flex flex-1 gap-[20px] mobile:flex-col min-h-0">
      <div className="w-[260px] mobile:w-full shrink-0 flex flex-col gap-[10px]">
        <button
          onClick={() => open(null)}
          className="h-[40px] rounded-[8px] bg-btnPrimary text-white font-[600]"
        >
          + {t('autoedit_new_edit', 'New edit')}
        </button>
        <BotStatus />
        <div className="text-[12px] uppercase tracking-wide text-textItemBlur mt-[6px]">
          {t('autoedit_edits', 'Edits')}
        </div>
        {error ? (
          <div className="text-red-400 text-[13px]">{String(error.message || error)}</div>
        ) : null}
        <div className="flex flex-col gap-[6px] overflow-y-auto">
          {(edits || []).map((e) => (
            <button
              key={e.id}
              onClick={() => open(e.id)}
              className={clsx(
                'text-start rounded-[8px] px-[12px] py-[10px] border transition-colors',
                e.id === editId
                  ? 'border-btnPrimary bg-[#612BD3]/20'
                  : 'border-newTableBorder hover:bg-[#612BD3]/10'
              )}
            >
              <div className="truncate text-[13px] font-[600]" title={e.createdBy ? `Started by ${e.createdBy}` : undefined}>
                {e.createdBy ? '🤖 ' : ''}
                {e.names.length > 1
                  ? `${e.names.length} ${t('autoedit_clips', 'clips')}`
                  : e.names[0] || e.id}
              </div>
              <div className="text-[12px] text-textItemBlur">
                {e.createdAt.slice(5, 16).replace('T', ' ')} ·{' '}
                {e.status === 'ready'
                  ? `${formatTime(e.sourceDurationMs)} → ${formatTime(e.durationMs)}`
                  : e.status}
                {e.renders ? ` · ${e.renders} ${t('autoedit_renders', 'render(s)')}` : ''}
              </div>
            </button>
          ))}
          {edits && edits.length === 0 ? (
            <div className="text-[13px] text-textItemBlur">
              {t('autoedit_no_edits', 'No edits yet.')}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex-1 min-w-0">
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
