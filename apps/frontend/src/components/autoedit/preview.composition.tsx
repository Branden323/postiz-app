'use client';

// AutoEdit (fork addition): the final video drawn live in the browser by
// Remotion's Player, from the same plan the renderer uses (AutoEdit
// /edits/:id/preview). Mirrors the ffmpeg render: title card, pieces with speed
// / zoom / mute / fit, paged word-by-word captions, overlays, watermark, music
// (ducked while someone speaks). Loudness normalising only happens in renders.
import React from 'react';
import { AbsoluteFill, Html5Audio, Html5Video, Img, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Fit, PreviewCaption, PreviewData } from './autoedit.api';

export type PreviewProps = {
  data: PreviewData;
  fit: Fit;
  showCaptions: boolean;
  /** Render-panel tweaks shown live (position, highlight colour, caps). */
  captionOverrides: { position?: 'top' | 'middle' | 'bottom'; highlightColor?: string; uppercase?: boolean };
};

const FONT: Record<PreviewData['captionStyle']['font'], { family: string; weight: number }> = {
  montserrat: { family: "'Montserrat', sans-serif", weight: 800 },
  inter: { family: "'Inter', sans-serif", weight: 700 },
  bebas: { family: "'Bebas Neue', sans-serif", weight: 400 },
};

const msToFrames = (ms: number, fps: number) => Math.round((ms / 1000) * fps);

/** Same paging as the renderer: up to maxWords words, broken at pauses > 700 ms. */
const pagesOf = (captions: PreviewCaption[], maxWords: number) => {
  const pages: PreviewCaption[][] = [];
  let page: PreviewCaption[] = [];
  for (const c of captions) {
    const prev = page[page.length - 1];
    if (page.length >= maxWords || (prev && c.startMs - prev.endMs > 700)) {
      pages.push(page);
      page = [];
    }
    page.push(c);
  }
  if (page.length) pages.push(page);
  return pages;
};

const VideoPiece: React.FC<{ src: string; trimBefore: number; speed: number; zoom: number; muted: boolean; fit: Fit }> = ({
  src,
  trimBefore,
  speed,
  zoom,
  muted,
  fit,
}) => (
  <AbsoluteFill style={{ backgroundColor: 'black', overflow: 'hidden' }}>
    <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
      {fit === 'blur' ? (
        <AbsoluteFill style={{ transform: 'scale(1.15)', filter: 'blur(40px) brightness(0.8)' }}>
          <Html5Video src={src} trimBefore={trimBefore} playbackRate={speed} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      ) : null}
      <Html5Video
        src={src}
        trimBefore={trimBefore}
        playbackRate={speed}
        muted={muted}
        // positioned, or the blurred copy (also positioned) is painted over it
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit === 'crop' ? 'cover' : 'contain' }}
      />
    </AbsoluteFill>
  </AbsoluteFill>
);

const TitleCard: React.FC<{ text: string; background: string; color: string; durationInFrames: number }> = ({ text, background, color, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const fade = Math.round(0.3 * fps);
  const opacity = interpolate(frame, [0, fade, Math.max(fade + 1, durationInFrames - fade), durationInFrames], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ backgroundColor: background, justifyContent: 'center', alignItems: 'center', padding: `0 ${width * 0.1}px` }}>
      <div
        style={{
          opacity,
          color,
          fontFamily: FONT.montserrat.family,
          fontWeight: 800,
          fontSize: Math.min(width, height) * 0.085,
          textAlign: 'center',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.2,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const justify = (p: 'top' | 'middle' | 'bottom') => (p === 'top' ? 'flex-start' : p === 'middle' ? 'center' : 'flex-end');

const Captions: React.FC<{ data: PreviewData; overrides: PreviewProps['captionOverrides'] }> = ({ data, overrides }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const style = { ...data.captionStyle, ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)) };
  const pages = React.useMemo(() => pagesOf(data.captions, Math.max(1, style.maxWords)), [data.captions, style.maxWords]);
  const ms = (frame / fps) * 1000;
  const index = pages.findIndex((p, i) => {
    const next = pages[i + 1];
    const end = next ? Math.min(next[0].startMs, p[p.length - 1].endMs + 1200) : p[p.length - 1].endMs + 600;
    return ms >= p[0].startMs && ms < end;
  });
  if (index < 0) return null;
  const page = pages[index];
  const font = FONT[style.font];
  const size = (Math.min(width, height) * style.sizePct) / 100;
  const highlight = style.highlightColor.toUpperCase() !== style.color.toUpperCase();
  return (
    <AbsoluteFill style={{ justifyContent: justify(style.position), alignItems: 'center', padding: `${height * 0.12}px ${width * 0.08}px` }}>
      <div
        style={{
          fontFamily: font.family,
          fontWeight: font.weight,
          fontSize: size,
          lineHeight: 1.2,
          textAlign: 'center',
          color: style.color,
          textTransform: style.uppercase ? 'uppercase' : 'none',
          ...(style.box
            ? { backgroundColor: 'rgba(0,0,0,0.65)', padding: `${size * 0.15}px ${size * 0.3}px`, borderRadius: size * 0.1 }
            : { WebkitTextStroke: `${Math.max(2, size / 14)}px black`, paintOrder: 'stroke', textShadow: '0 3px 10px rgba(0,0,0,0.6)' }),
        }}
      >
        {page.map((c, k) => {
          const next = page[k + 1];
          const active = highlight && ms >= c.startMs && ms < (next ? next.startMs : c.endMs + 600);
          return (
            <span key={k} style={{ color: active ? style.highlightColor : undefined }}>
              {k === 0 ? c.text.trimStart() : c.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Overlays: React.FC<{ data: PreviewData }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const min = Math.min(width, height);
  const sizes = { small: min * 0.045, medium: min * 0.065, large: min * 0.09 };
  return (
    <>
      {data.overlays
        .filter((o) => ms >= o.startMs && ms < o.endMs)
        .map((o, i) => {
          const opacity = Math.min(1, (ms - o.startMs) / 200, (o.endMs - ms) / 200);
          return (
            <AbsoluteFill key={i} style={{ justifyContent: justify(o.position), alignItems: 'center', padding: `${height * 0.12}px ${width * 0.08}px` }}>
              <div
                style={{
                  opacity,
                  fontFamily: FONT.montserrat.family,
                  fontWeight: 800,
                  fontSize: sizes[o.size],
                  color: 'white',
                  backgroundColor: 'rgba(0,0,0,0.65)',
                  padding: `${sizes[o.size] * 0.15}px ${sizes[o.size] * 0.3}px`,
                  borderRadius: sizes[o.size] * 0.1,
                  textAlign: 'center',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {o.text}
              </div>
            </AbsoluteFill>
          );
        })}
    </>
  );
};

const Watermark: React.FC<{ wm: NonNullable<PreviewData['watermark']> }> = ({ wm }) => {
  const { width, height } = useVideoConfig();
  const margin = Math.min(width, height) * 0.04;
  return (
    <Img
      src={wm.url!}
      style={{
        position: 'absolute',
        width: (width * wm.scalePct) / 100,
        opacity: wm.opacity,
        [wm.position.startsWith('top') ? 'top' : 'bottom']: margin,
        [wm.position.endsWith('left') ? 'left' : 'right']: margin,
      }}
    />
  );
};

export const PreviewComposition: React.FC<PreviewProps> = ({ data, fit, showCaptions, captionOverrides }) => {
  const { fps } = useVideoConfig();
  // music ducks while a word is being spoken (the render uses a compressor; close enough to judge)
  const words = data.captions;
  const musicVolume = (f: number) => {
    if (!data.music) return 0;
    if (!data.music.duck) return data.music.volume;
    const ms = (f / fps) * 1000;
    const speaking = words.some((w) => ms >= w.startMs - 150 && ms <= w.endMs + 250);
    return speaking ? data.music.volume * 0.35 : data.music.volume;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: 'black' }}>
      {data.pieces.map((p, i) => {
        const from = msToFrames(p.outStartMs, fps);
        const durationInFrames = Math.max(1, msToFrames(p.outEndMs, fps) - from);
        if (p.kind === 'title') {
          return data.titleCard ? (
            <Sequence key={i} from={from} durationInFrames={durationInFrames}>
              <TitleCard {...data.titleCard} durationInFrames={durationInFrames} />
            </Sequence>
          ) : null;
        }
        const src = data.sources[p.source];
        if (!src?.url) return null;
        return (
          <Sequence key={i} from={from} durationInFrames={durationInFrames} premountFor={Math.round(fps)}>
            <VideoPiece
              src={src.url}
              trimBefore={msToFrames(p.startMs, fps)}
              speed={p.speed}
              zoom={p.zoom}
              muted={p.muted || !src.hasAudio}
              fit={fit}
            />
          </Sequence>
        );
      })}
      {showCaptions && data.captions.length ? <Captions data={data} overrides={captionOverrides} /> : null}
      {data.overlays.length ? <Overlays data={data} /> : null}
      {data.watermark?.url ? <Watermark wm={data.watermark} /> : null}
      {data.music?.url ? <Html5Audio src={data.music.url} loop volume={musicVolume} /> : null}
    </AbsoluteFill>
  );
};
