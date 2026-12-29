'use client';

// AutoEdit (fork addition): one edit in the sidebar, with its ⋯ menu.
import { FC, ReactNode, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { editName, EditSummary, formatShort, Job, useAutoEdit } from './autoedit.api';
import { Icon } from './ui';

/** Where the menu ends, measured from the top of its row. */
const MENU_BOTTOM = 36 + 112;

export const EditRow: FC<{
  edit: EditSummary;
  active: boolean;
  onOpen: () => void;
  onRenamed: () => void;
  onDuplicated: (id: string) => void;
  onDeleted: () => void;
}> = ({ edit: e, active, onOpen, onRenamed, onDuplicated, onDeleted }) => {
  const t = useT();
  const api = useAutoEdit();
  const toaster = useToaster();
  const [menu, setMenu] = useState(false);
  const [up, setUp] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const name = editName(e);

  useEffect(() => {
    if (!menu) return;
    const outside = (ev: MouseEvent) => {
      if (!root.current?.contains(ev.target as Node)) setMenu(false);
    };
    const escape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenu(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toaster.show((err as Error).message, 'warning');
    }
    setBusy(false);
  };

  const saveName = () => {
    if (draft === null || busy || cancelled.current) return;
    const next = draft.trim();
    if (next === (e.name || '')) return setDraft(null);
    run(async () => {
      await api(`/edits/${e.id}/name`, { name: next });
      onRenamed();
    }).then(() => setDraft(null));
  };

  const duplicate = () =>
    run(async () => {
      const copy = await api<Job>(`/edits/${e.id}/duplicate`, { name: `${name.replace(/[“”]/g, '').slice(0, 75)} copy` });
      onDuplicated(copy.id);
    });

  const remove = async () => {
    const sure = await deleteDialog(
      t('autoedit_delete_help', 'This deletes the edit and its renders. Videos already in Media stay there.'),
      t('autoedit_delete', 'Delete'),
      `${t('autoedit_delete', 'Delete')} ${name}?`,
      t('autoedit_cancel', 'Cancel'),
      true
    );
    if (!sure) return;
    run(async () => {
      await api(`/edits/${e.id}/delete`, {});
      onDeleted();
    });
  };

  const r = e.latestRender;
  const working = e.status === 'queued' || e.status === 'analyzing' || r?.status === 'queued' || r?.status === 'rendering';
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const state: ReactNode =
    e.status === 'failed' ? (
      <span className="text-red-500">{t('autoedit_analysis_failed', 'Analysis failed')}</span>
    ) : e.status === 'queued' ? (
      t('autoedit_waiting', 'Waiting')
    ) : e.status === 'analyzing' ? (
      `${t('autoedit_analyzing', 'Analyzing')}…`
    ) : r?.status === 'queued' ? (
      t('autoedit_render_waiting', 'Render waiting')
    ) : r?.status === 'rendering' ? (
      `${t('autoedit_rendering_short', 'Rendering')} · ${Math.round(r.progress)}%`
    ) : r?.status === 'failed' ? (
      <span className="text-red-500">{t('autoedit_render_failed', 'Render failed')}</span>
    ) : (
      [
        e.names.length > 1 ? count(e.names.length, t('autoedit_clip_one', 'clip'), t('autoedit_clips', 'clips')) : '',
        e.rendersDone
          ? count(e.rendersDone, t('autoedit_render_one', 'render'), t('autoedit_render_many', 'renders'))
          : t('autoedit_not_rendered', 'Not rendered'),
      ]
        .filter(Boolean)
        .join(' · ')
    );

  const item = 'w-full h-[34px] px-[10px] rounded-[6px] text-start text-[13px] hover:bg-boxHover disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div
      ref={root}
      title={draft === null && !menu ? `${name}\n${new Date(e.createdAt).toLocaleString()}` : undefined}
      className={clsx(
        'group relative rounded-[8px] flex items-center gap-[10px] p-[8px] min-h-[76px] transition-colors',
        active ? 'bg-[#612BD3]/20' : 'hover:bg-boxHover',
        busy && 'opacity-60'
      )}
    >
      {/* the whole row opens the edit; the menu and the name field sit above it */}
      <button
        onClick={onOpen}
        aria-label={name}
        aria-current={active ? 'page' : undefined}
        className="absolute inset-0 rounded-[8px] outline-none focus-visible:ring-2 focus-visible:ring-[#612BD3]"
      />
      <span className="relative pointer-events-none w-[48px] h-[56px] rounded-[6px] overflow-hidden bg-btnSimple text-textItemBlur flex items-center justify-center shrink-0">
        {e.coverUrl ? <img src={e.coverUrl} alt="" className="w-full h-full object-cover" /> : <Icon name="film" size={18} />}
      </span>
      <div className="relative pointer-events-none flex-1 min-w-0 flex flex-col gap-[2px] text-[12px] text-textItemBlur">
        {draft === null ? (
          <span className="flex items-center gap-[5px] pe-[24px] text-[13px] font-[600] text-newTextColor">
            <span className="line-clamp-2 break-words leading-[17px]">{name}</span>
            {e.createdBy ? <Icon name="bot" size={14} className="text-textItemBlur" /> : null}
          </span>
        ) : (
          <input
            autoFocus
            maxLength={80}
            value={draft}
            disabled={busy}
            aria-label={t('autoedit_edit_name', 'Name of the edit')}
            placeholder={name}
            onFocus={(ev) => ev.target.select()}
            onChange={(ev) => setDraft(ev.target.value)}
            onBlur={saveName}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') saveName();
              if (ev.key === 'Escape') {
                // removing the field can fire blur, which would save
                cancelled.current = true;
                setDraft(null);
              }
            }}
            className="pointer-events-auto w-full h-[26px] rounded-[6px] px-[6px] bg-input border border-btnPrimary text-[13px] text-newTextColor outline-none"
          />
        )}
        {e.status === 'ready' ? (
          <span className="truncate tabular-nums">
            {formatShort(e.sourceDurationMs)} → {formatShort(e.durationMs)}
          </span>
        ) : null}
        <span className="truncate">{state}</span>
      </div>
      {draft === null ? (
        <button
          aria-label={`${t('autoedit_more', 'More actions')}: ${name}`}
          aria-expanded={menu}
          disabled={busy}
          onClick={() => {
            // the page's frame cuts off what sticks out, so the last rows open upwards
            const frame = document.getElementById('autoedit-editor')?.getBoundingClientRect().bottom ?? Infinity;
            setUp((root.current?.getBoundingClientRect().top ?? 0) + MENU_BOTTOM > frame);
            setMenu(!menu);
          }}
          className={clsx(
            'absolute top-[8px] end-[6px] w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-textItemBlur hover:text-newTextColor hover:bg-btnSimple',
            'focus-visible:opacity-100 group-hover:opacity-100 mobile:opacity-100',
            menu || active ? 'opacity-100' : 'opacity-0'
          )}
        >
          <Icon name="more" />
        </button>
      ) : null}
      {menu ? (
        <div
          className={clsx(
            'absolute z-[200] end-[6px] w-[150px] rounded-[8px] border border-newTableBorder bg-newBgColorInner shadow-menu p-[4px]',
            up ? 'bottom-[calc(100%-6px)]' : 'top-[36px]'
          )}
        >
          <button
            className={item}
            onClick={() => {
              setMenu(false);
              cancelled.current = false;
              setDraft(e.name || '');
            }}
          >
            {t('autoedit_rename', 'Rename')}
          </button>
          <button
            className={item}
            disabled={e.status !== 'ready'}
            onClick={() => {
              setMenu(false);
              duplicate();
            }}
          >
            {t('autoedit_duplicate', 'Duplicate')}
          </button>
          <button
            className={clsx(item, 'text-red-500')}
            disabled={working}
            title={working ? t('autoedit_delete_busy', 'Wait until it has finished') : undefined}
            onClick={() => {
              setMenu(false);
              remove();
            }}
          >
            {t('autoedit_delete', 'Delete')}
          </button>
        </div>
      ) : null}
    </div>
  );
};
