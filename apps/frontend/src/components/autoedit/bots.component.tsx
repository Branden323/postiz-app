'use client';

// AutoEdit (fork addition): shows whether a bot is connected (has used the
// editing tools through the Postiz MCP recently) and how to connect one.
import { FC, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { ActivitySummary, ago, toolLabel, useAutoEdit } from './autoedit.api';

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
          {t('autoedit_last_action', 'Last action')}: {toolLabel(lastAction.tool)} · {ago(lastAction.at)}
          {lastAction.ok ? '' : ` · ${t('autoedit_failed_short', 'Failed')}`}
        </div>
      ) : last ? (
        <div className="text-textItemBlur">
          {t('autoedit_last_bot', 'Last bot')}: {last.name} · {ago(last.lastSeenAt)}
        </div>
      ) : null}
      <button onClick={() => setHelp(!help)} className="text-start text-textItemBlur underline hover:text-newTextColor">
        {help ? t('autoedit_hide', 'Hide') : t('autoedit_how_connect', 'How to connect a bot')}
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

/** This edit's recent bot actions. */
export const EditActivity: FC<{ id: string }> = ({ id }) => {
  const t = useT();
  const api = useAutoEdit();
  const { data } = useSWR<ActivitySummary>(['autoedit-activity', id], () => api<ActivitySummary>(`/activity?editId=${id}`), {
    refreshInterval: 8000,
  });
  if (!data?.recent.length) return null;
  return (
    <div className="rounded-[12px] border border-newTableBorder bg-newBgColorInner p-[18px]">
      <div className="text-[15px] font-[600] mb-[8px]">🤖 {t('autoedit_bot_activity', 'Bot activity')}</div>
      <ul className="flex flex-col gap-[4px] text-[13px] max-h-[220px] overflow-y-auto">
        {data.recent.slice(0, 15).map((a, i) => (
          <li key={i} className="flex gap-[8px]">
            <span className="text-textItemBlur w-[80px] shrink-0">{ago(a.at)}</span>
            <span className="font-[600] shrink-0">{a.client}</span>
            <span className={clsx(a.ok ? '' : 'text-red-400')}>
              {toolLabel(a.tool)}
              {a.ok ? '' : ` (${t('autoedit_failed_short', 'Failed').toLowerCase()})`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
