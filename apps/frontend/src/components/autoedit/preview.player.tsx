'use client';

// AutoEdit (fork addition): the live preview — Remotion's Player around
// PreviewComposition. Loaded with next/dynamic (no server rendering).
import React, { useEffect } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { PreviewComposition, type PreviewProps } from './preview.composition';

const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Montserrat:wght@800&family=Inter:wght@700&family=Bebas+Neue&display=swap';

export const PreviewPlayer: React.FC<
  PreviewProps & {
    playerRef: React.RefObject<PlayerRef | null>;
    onFrame: (ms: number) => void;
  }
> = ({ playerRef, onFrame, ...props }) => {
  const { data } = props;
  const fps = data.fps;
  const durationInFrames = Math.max(1, Math.round((data.durationMs / 1000) * fps));

  // the caption fonts, once per page
  useEffect(() => {
    if (document.querySelector('link[data-autoedit-fonts]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_HREF;
    link.dataset.autoeditFonts = '1';
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const handler = (e: { detail: { frame: number } }) => onFrame((e.detail.frame / fps) * 1000);
    p.addEventListener('frameupdate', handler);
    p.addEventListener('seeked', handler);
    return () => {
      p.removeEventListener('frameupdate', handler);
      p.removeEventListener('seeked', handler);
    };
  }, [playerRef, onFrame, fps]);

  return (
    <Player
      ref={playerRef}
      component={PreviewComposition}
      inputProps={props}
      durationInFrames={durationInFrames}
      fps={fps}
      compositionWidth={data.width}
      compositionHeight={data.height}
      controls
      clickToPlay
      doubleClickToFullscreen
      spaceKeyToPlayOrPause
      acknowledgeRemotionLicense
      style={{
        width: `min(100%, calc(min(56vh, 520px) * ${data.width / data.height}))`,
        aspectRatio: `${data.width} / ${data.height}`,
        borderRadius: 10,
        background: 'black',
      }}
    />
  );
};
