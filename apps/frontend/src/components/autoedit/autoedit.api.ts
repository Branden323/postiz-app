'use client';

// AutoEdit (fork addition, see AUTOEDIT.md): types and requests for the video
// editor. Everything goes through Postiz's own backend (/autoedit/*), which
// forwards to the AutoEdit service.
import { useCallback } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

export type Interval = { startMs: number; endMs: number };

export type LibraryVideo = {
  id: string;
  name: string;
  url: string;
  createdAt: string;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean | null;
};

export type EditSummary = {
  id: string;
  createdAt: string;
  status: 'queued' | 'analyzing' | 'ready' | 'failed';
  names: string[];
  sourceDurationMs: number;
  durationMs: number | null;
  renders: number;
};

export type Sentence = {
  id: number;
  source: number;
  startMs: number;
  endMs: number;
  text: string;
  flags: string[];
};

export type Segment = { source: number; startMs: number; endMs: number };

export type EditResult = {
  options: {
    maxPauseMs: number;
    padMs: number;
    removeFillers: boolean;
    removeSentenceIds: number[];
  };
  segments: Segment[];
  durationMs: number;
  sourceDurationMs: number;
  removed: { pausesMs: number; fillers: number; sentences: number[]; manualMs: number };
};

export type Aspect = 'original' | '9:16' | '1:1' | '4:5' | '16:9';
export type Fit = 'blur' | 'crop' | 'contain';

export type RenderRecord = {
  id: string;
  kind?: 'full' | 'clip';
  label?: string;
  status: 'queued' | 'rendering' | 'done' | 'failed';
  progress: number;
  aspect: Aspect;
  fit: Fit;
  captions: boolean;
  width?: number;
  height?: number;
  durationMs?: number;
  error?: string;
  createdAt: string;
  postiz?: { mediaId: string; path: string; postGroup?: string };
  previewUrl: string | null;
  thumbUrl: string | null;
};

export type Job = {
  id: string;
  createdAt: string;
  status: EditSummary['status'];
  progress: string;
  error: string | null;
  sources: {
    name: string;
    url: string | null;
    durationMs: number;
    width: number;
    height: number;
    hasAudio: boolean;
  }[];
  sentences: Sentence[];
  edit: EditResult | null;
  /** Effects, text, audio and trims in words (set by bots via the MCP). */
  settings?: string[];
  queue: number;
  renders: RenderRecord[];
};

export type Channel = { id: string; name: string; identifier: string; disabled: boolean };

export const isBusy = (job: Job) =>
  job.status === 'queued' ||
  job.status === 'analyzing' ||
  job.renders.some((r) => r.status === 'queued' || r.status === 'rendering');

export const formatTime = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined) return '–';
  const t = ms / 1000;
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
};

/** GET/POST to /autoedit/*; throws with AutoEdit's error message. */
export const useAutoEdit = () => {
  const fetch = useFetch();
  return useCallback(
    async <T>(path: string, body?: unknown): Promise<T> => {
      const res = await fetch(`/autoedit${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [fetch]
  );
};
