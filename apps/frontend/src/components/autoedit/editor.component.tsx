'use client';

// AutoEdit (fork addition, see AUTOEDIT.md): the Editor page.
//   /editor               → pick clips for a new edit
//   /editor?video=<id>    → same, with that Postiz media preselected (Media page "Edit")
//   /editor?edit=<id>     → an edit: transcript, cuts, renders
import { FC, useCallback, useMemo, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import clsx from 'clsx';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { editName, EditSummary, useAutoEdit } from './autoedit.api';
import { EditRow } from './edit-row.component';
import { NewEdit } from './new-edit.component';
import { EditView } from './edit-view.component';
import { BotStatus } from './bots.component';
import { Icon } from './ui';

const isWorking = (e: EditSummary) =>
  e.status === 'queued' || e.status === 'analyzing' || e.latestRender?.status === 'queued' || e.latestRender?.status === 'rendering';

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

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
    { refreshInterval: (latest) => (latest?.some(isWorking) ? 3000 : 10000) }
  );

  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const { mutate } = useSWRConfig();
  // newest first, under Today / Yesterday / Dec 23
  const groups = useMemo(() => {
    const today = dayOf(new Date());
    const out: { key: number; label: string; edits: EditSummary[] }[] = [];
    for (const e of edits || []) {
      if (needle && ![editName(e), ...e.names].some((n) => n.toLowerCase().includes(needle))) continue;
      const date = new Date(e.createdAt);
      const key = dayOf(date);
      // rounded: a day is 23 or 25 hours long when the clocks change
      const days = Math.round((today - key) / 86400000);
      if (out[out.length - 1]?.key !== key) {
        out.push({
          key,
          label:
            days <= 0
              ? t('autoedit_today', 'Today')
              : days === 1
              ? t('autoedit_yesterday', 'Yesterday')
              : date.toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
                }),
          edits: [],
        });
      }
      out[out.length - 1].edits.push(e);
    }
    return out;
  }, [edits, needle, t]);

  const open = useCallback(
    (id: string | null) => router.push(id ? `${pathname}?edit=${id}` : pathname),
    [router, pathname]
  );

  return (
    <div className="flex flex-1 gap-[20px] mobile:flex-col min-h-0">
      {/* on phones an open edit takes the whole screen; "All edits" goes back */}
      <div
        className={clsx(
          'w-[260px] mobile:w-full shrink-0 self-start rounded-[12px] border border-newTableBorder p-[16px] flex flex-col gap-[14px]',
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
        <div className="flex items-center justify-between text-[14px] font-[600] mt-[2px]">
          {t('autoedit_edits', 'Edits')}
          {edits ? <span className="text-[13px] font-[400] text-textItemBlur">{edits.length}</span> : null}
        </div>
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
        {/* rows reach into the padding so their text lines up with the headings */}
        <div className="flex flex-col gap-[14px] mx-[-8px]">
          {groups.map((g) => (
            <section key={g.key} className="flex flex-col gap-[4px]">
              <h3 className="px-[8px] text-[12px] text-textItemBlur">{g.label}</h3>
              {g.edits.map((e) => (
                <EditRow
                  key={e.id}
                  edit={e}
                  active={e.id === editId}
                  onOpen={() => open(e.id)}
                  onRenamed={() => {
                    reloadEdits();
                    mutate(['autoedit-edit', e.id]);
                  }}
                  onDuplicated={(id) => {
                    reloadEdits();
                    open(id);
                  }}
                  onDeleted={() => {
                    if (e.id === editId) open(null);
                    reloadEdits();
                  }}
                />
              ))}
            </section>
          ))}
          {edits && groups.length === 0 ? (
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
