'use client';

// AutoEdit (fork addition): shows whether a bot is connected (has used the
// editing tools through the Postiz MCP recently) and how to connect one.
import { FC, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { ActivitySummary, ago, toolLabel, useAutoEdit } from './autoedit.api';
import { button, Icon } from './ui';

export const BotStatus: FC = () => {
  const t = useT();
  const api = useAutoEdit();
  const [help, setHelp] = useState(false);
  const { data } = useSWR<ActivitySummary>('autoedit-activity', () => api<ActivitySummary>('/activity'), {
    refreshInterval: 10000,
  });
  const active = data?.clients.filter((c) => c.active) ?? [];
  const last = data?.clients[0];
  const lastAction = data?.recent[0];
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div
      className={clsx(
        'rounded-[10px] border px-[12px] py-[10px] text-[13px] flex flex-col gap-[4px]',
        active.length ? 'border-green-500/40 bg-green-500/10' : 'border-newTableBorder'
      )}
    >
      <div className="flex items-center gap-[8px] font-[600]">
        <span className={clsx('w-[8px] h-[8px] rounded-full', active.length ? 'bg-green-400 animate-pulse' : 'bg-textItemBlur')} />
        {active.length
          ? `${active.map((c) => c.name).join(', ')} ${t('autoedit_connected', 'connected')}`
          : t('autoedit_no_bot', 'No bot connected')}
      </div>
      {active.length && lastAction ? (
        <div className="text-textItemBlur">
          {toolLabel(lastAction.tool)} · {ago(lastAction.at)}
          {lastAction.ok ? '' : ` · ${t('autoedit_failed_short', 'Failed')}`}
        </div>
      ) : last ? (
        <div className="text-textItemBlur">
          {t('autoedit_last_bot', 'Last bot')}: {last.name} · {ago(last.lastSeenAt)}
        </div>
      ) : null}
      <button
        aria-expanded={help}
        onClick={() => setHelp(!help)}
        className="flex items-center gap-[6px] text-start text-textItemBlur hover:text-newTextColor"
      >
        {t('autoedit_connection_details', 'Connection details')}
        <Icon name="chevron" size={13} className={clsx('transition-transform', help ? '-rotate-90' : 'rotate-90')} />
      </button>
      {help ? (
        <div className="flex flex-col gap-[6px] text-textItemBlur">
          <div>
            <b className="text-newTextColor">Claude Code / Desktop</b>
            <code className="block break-all mt-[2px] text-[12px]">{`claude mcp add --transport http postiz ${origin}/api/mcp/<API key>`}</code>
            <span>
              {t('autoedit_api_key_where', 'API key: Settings → Developers → Public API.')}
            </span>
          </div>
          <div>
            <b className="text-newTextColor">claude.ai / ChatGPT</b>
            <code className="block break-all mt-[2px] text-[12px]">{`${origin}/mcp-oauth-dynamic`}</code>
            <span>{t('autoedit_connector_help', 'Add as a custom connector and sign in with Postiz.')}</span>
          </div>
          <div>{t('autoedit_connected_when', 'A bot shows as connected once it uses an editing tool (active in the last 15 minutes).')}</div>
        </div>
      ) : null}
    </div>
  );
};

/** Header button with this edit's recent bot actions in a panel. */
export const BotActivityButton: FC<{ id: string }> = ({ id }) => {
  const t = useT();
  const api = useAutoEdit();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { data } = useSWR<ActivitySummary>(['autoedit-activity', id], () => api<ActivitySummary>(`/activity?editId=${id}`), {
    refreshInterval: 8000,
  });

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!data?.recent.length) return null;
  return (
    <div ref={root} className="relative shrink-0">
      <button aria-expanded={open} onClick={() => setOpen(!open)} className={clsx(button, 'flex items-center gap-[6px]')}>
        <Icon name="bot" />
        {t('autoedit_bot_activity', 'Bot activity')} ({data.recent.length})
      </button>
      {open ? (
        <ul className="absolute end-0 top-[42px] z-[200] w-[340px] max-w-[calc(100vw-40px)] max-h-[320px] overflow-y-auto rounded-[12px] border border-newTableBorder bg-newBgColorInner shadow-menu p-[14px] flex flex-col gap-[10px] text-[13px]">
          {data.recent.map((a, i) => (
            <li key={i} className="flex gap-[10px]">
              <span className={clsx('mt-[6px] w-[7px] h-[7px] rounded-full shrink-0', a.ok ? 'bg-green-500' : 'bg-red-500')} />
              <span className="flex-1 min-w-0">
                <span className="block first-letter:uppercase">
                  {toolLabel(a.tool)}
                  {a.ok ? '' : ` — ${t('autoedit_failed_short', 'Failed').toLowerCase()}`}
                </span>
                <span className="text-textItemBlur text-[12px]">
                  {a.client} · {ago(a.at)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
