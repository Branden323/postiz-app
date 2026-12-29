'use client';

// AutoEdit (fork addition): the final video as a strip — one block per piece,
// coloured by clip, with the title card, speed changes, zoom and muted parts
// marked; text overlays on a second row; a playhead. Click to jump there.
import { FC, ReactNode, useRef } from 'react';
import clsx from 'clsx';
import { formatTime, type PreviewData } from './autoedit.api';
import { Icon } from './ui';

// no purple: that colour is the title card
const COLORS = ['#22B8CF', '#F59F00', '#51CF66', '#FF6B6B', '#339AF0', '#FCC419', '#20C997', '#FF922B'];

const LegendItem: FC<{ mark: ReactNode; children: ReactNode }> = ({ mark, children }) => (
  <span className="flex items-center gap-[4px]">
    {mark}
    {children}
  </span>
);

export const Timeline: FC<{ data: PreviewData; currentMs: number; onSeek: (ms: number) => void }> = ({ data, currentMs, onSeek }) => {
  const strip = useRef<HTMLDivElement>(null);
  const total = Math.max(1, data.durationMs);
  const pct = (ms: number) => `${(Math.max(0, Math.min(total, ms)) / total) * 100}%`;
  const seek = (clientX: number) => {
    const el = strip.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * total);
  };
  const step = total > 120000 ? 30000 : total > 45000 ? 10000 : 5000;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);

  return (
    <div className="flex flex-col gap-[4px] select-none">
      <div ref={strip} className="relative cursor-pointer" onMouseDown={(e) => seek(e.clientX)}>
        {/* row 1: the pieces of the final video */}
        <div className="relative h-[34px] rounded-[6px] overflow-hidden bg-btnSimple">
          {data.pieces.map((p, i) => {
            const w = ((p.outEndMs - p.outStartMs) / total) * 100;
            const label =
              p.kind === 'title'
                ? 'Title'
                : [`${p.source + 1}`, p.speed !== 1 ? `${p.speed}×` : ''].filter(Boolean).join(' ');
            const title =
              p.kind === 'title'
                ? `Title card ${formatTime(p.outStartMs)}–${formatTime(p.outEndMs)}`
                : `Clip ${p.source + 1} (${data.sources[p.source]?.name}) ${formatTime(p.startMs)}–${formatTime(p.endMs)} → ${formatTime(p.outStartMs)}` +
                  `${p.speed !== 1 ? ` · ${p.speed}× speed` : ''}${p.zoom > 1.001 ? ` · zoom ×${p.zoom}` : ''}${p.muted ? ' · muted' : ''}`;
            return (
              <div
                key={i}
                title={title}
                className={clsx('absolute top-0 bottom-0 border-e border-black/40 text-[10px] text-white font-[600] overflow-hidden whitespace-nowrap px-[3px] leading-[34px]')}
                style={{
                  left: pct(p.outStartMs),
                  width: `${w}%`,
                  background: p.kind === 'title' ? '#612BD3' : COLORS[p.source % COLORS.length],
                  opacity: p.kind === 'video' && p.muted ? 0.55 : 1,
                  backgroundImage:
                    p.kind === 'video' && p.speed !== 1 ? 'repeating-linear-gradient(135deg, rgba(255,255,255,0.18) 0 4px, transparent 4px 9px)' : undefined,
                }}
              >
                {w > 2.5 ? (
                  <span className="flex items-center gap-[3px] h-full">
                    {label}
                    {p.kind === 'video' && p.zoom > 1.001 ? <Icon name="zoom" size={11} /> : null}
                    {p.kind === 'video' && p.muted ? <Icon name="mute" size={11} /> : null}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {/* row 2: text overlays */}
        {data.overlays.length ? (
          <div className="relative h-[18px] mt-[3px]">
            {data.overlays.map((o, i) => (
              <div
                key={i}
                title={`"${o.text}" ${formatTime(o.startMs)}–${formatTime(o.endMs)}`}
                className="absolute top-0 bottom-0 rounded-[4px] bg-yellow-400/80 text-black text-[10px] font-[600] px-[4px] overflow-hidden whitespace-nowrap leading-[18px]"
                style={{ left: pct(o.startMs), width: `${((o.endMs - o.startMs) / total) * 100}%` }}
              >
                {o.text}
              </div>
            ))}
          </div>
        ) : null}
        {/* playhead */}
        <div className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-newTextColor shadow pointer-events-none" style={{ left: pct(currentMs) }} />
      </div>
      <div className="relative h-[14px] text-[10px] text-textItemBlur">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: pct(t) }}>
            {formatTime(t).replace(/\.\d$/, '')}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-[10px] text-[11px] text-textItemBlur">
        {data.sources.map((s, i) => (
          <span key={i} className="flex items-center gap-[4px]">
            <span className="w-[10px] h-[10px] rounded-[2px]" style={{ background: COLORS[i % COLORS.length] }} />
            {i + 1}. {s.name.length > 24 ? `${s.name.slice(0, 22)}…` : s.name}
          </span>
        ))}
        {data.titleCard ? <LegendItem mark={<span className="w-[10px] h-[10px] rounded-[2px] bg-[#612BD3]" />}>title card</LegendItem> : null}
        {data.pieces.some((p) => p.kind === 'video' && p.speed !== 1) ? <span>▨ speed change</span> : null}
        {data.pieces.some((p) => p.kind === 'video' && p.zoom > 1.001) ? <LegendItem mark={<Icon name="zoom" size={11} />}>zoom</LegendItem> : null}
        {data.pieces.some((p) => p.kind === 'video' && p.muted) ? <LegendItem mark={<Icon name="mute" size={11} />}>muted</LegendItem> : null}
        {data.overlays.length ? <LegendItem mark={<span className="w-[10px] h-[10px] rounded-[2px] bg-yellow-400" />}>text overlay</LegendItem> : null}
      </div>
    </div>
  );
};
