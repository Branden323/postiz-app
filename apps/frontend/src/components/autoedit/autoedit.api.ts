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
  /** Older AutoEdit services don't send it. */
  sizeBytes?: number | null;
};

export type EditSummary = {
  id: string;
  /** Chosen by the user or a bot. */
  name: string | null;
  /** The first words of the cut. */
  opening: string | null;
  createdAt: string;
  status: 'queued' | 'analyzing' | 'ready' | 'failed';
  names: string[];
  sourceDurationMs: number;
  durationMs: number | null;
  renders: number;
  /** The bot that started this edit (null = started on this page). */
  createdBy?: string | null;
  rendersDone: number;
  /** The newest render while it is waiting, running or failed. */
  latestRender: { status: 'queued' | 'rendering' | 'failed'; progress: number } | null;
  /** A frame of the first clip. */
  coverUrl: string | null;
};

export type ActivityItem = { at: string; client: string; tool: string; editId: string | null; ok: boolean };
export type ActivitySummary = {
  clients: { name: string; lastSeenAt: string; calls: number; active: boolean }[];
  recent: ActivityItem[];
};

/** Uploads often get random names (cae3280f92fe….mp4), which say nothing. */
const isRandomName = (base: string) => /^[0-9a-f-]{16,}$/i.test(base);

/** The name to show for an edit: chosen → file name → first words spoken → date. */
export const editName = (e: { name?: string | null; opening?: string | null; names: string[]; createdAt: string }) => {
  if (e.name) return e.name;
  const base = (e.names[0] || '').replace(/\.[a-z0-9]{2,4}$/i, '');
  if (base && !isRandomName(base)) return e.names.length > 1 ? `${base} +${e.names.length - 1} more` : base;
  if (e.opening) return `“${e.opening}”`;
  const when = new Date(e.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `Untitled edit · ${when}`;
};

/** "2 min ago" */
export const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

const TOOL_LABELS: Record<string, string> = {
  autoeditListVideos: 'Looked through Media',
  autoeditCreateEdit: 'Started an edit',
  autoeditListEdits: 'Looked through the edits',
  autoeditGetEdit: 'Read the edit',
  autoeditRenameEdit: 'Named the edit',
  autoeditUpdateClips: 'Changed the clips',
  autoeditSetCuts: 'Changed the cuts',
  autoeditSetEffects: 'Changed speed, zoom or mute',
  autoeditSetText: 'Changed text or captions',
  autoeditSetAudio: 'Changed the audio',
  autoeditSuggestClips: 'Looked for highlights',
  autoeditCreateClips: 'Made short clips',
  autoeditRender: 'Started a render',
  autoeditGetRender: 'Checked a render',
  autoeditSetThumbnail: 'Changed the thumbnail',
  autoeditGetTranscript: 'Read the transcript',
  autoeditSendToMedia: 'Added a video to Media',
  autoeditDuplicateEdit: 'Duplicated an edit',
  autoeditDelete: 'Deleted an edit or render',
};

/** What a bot did, in words; an unknown tool falls back to its name ("set cuts"). */
export const toolLabel = (tool: string) =>
  TOOL_LABELS[tool] ??
  tool
    .replace(/^autoedit/, '')
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .toLowerCase();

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
  name: string | null;
  opening: string | null;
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

export type PreviewPiece =
  | { kind: 'title'; outStartMs: number; outEndMs: number }
  | { kind: 'video'; source: number; startMs: number; endMs: number; speed: number; zoom: number; muted: boolean; outStartMs: number; outEndMs: number };

export type PreviewCaption = { text: string; startMs: number; endMs: number };

export type PreviewData = {
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  pieces: PreviewPiece[];
  sources: { name: string; url: string | null; width: number; height: number; hasAudio: boolean }[];
  captions: PreviewCaption[];
  captionStyle: {
    preset: string;
    font: 'montserrat' | 'inter' | 'bebas';
    sizePct: number;
    color: string;
    highlightColor: string;
    position: 'top' | 'middle' | 'bottom';
    box: boolean;
    uppercase: boolean;
    maxWords: number;
  };
  overlays: { text: string; startMs: number; endMs: number; position: 'top' | 'middle' | 'bottom'; size: 'small' | 'medium' | 'large' }[];
  titleCard: { text: string; seconds: number; background: string; color: string } | null;
  watermark: { url: string | null; position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; opacity: number; scalePct: number } | null;
  music: { url: string | null; volume: number; duck: boolean } | null;
  sentenceTimes: { id: number; startMs: number; endMs: number }[];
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

/** "1:42" — whole seconds (rounded down, like the player's clock), for lists and headings. */
export const formatShort = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined) return '–';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** "18 MB" */
export const formatSize = (bytes: number) => {
  const mb = bytes / 1e6;
  if (mb >= 1000) return `${(mb / 1000).toFixed(1)} GB`;
  return mb >= 1 ? `${Math.round(mb)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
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
