// AutoEdit (fork addition, see AUTOEDIT.md): video editing tools for bots on
// the Postiz MCP (and the in-app Agent). Thin wrappers around the AutoEdit
// service; the bot decides what to cut, the service does the work.
import { Injectable } from '@nestjs/common';
import { createTool } from '@mastra/core/tools';
import z from 'zod';
import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { autoEditCall, autoEditConfigured } from './autoedit.client';

type Api = <T = any>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;

/** The bot's MCP client (best effort: its user agent), or the in-app Agent. */
const clientOf = (context: any): string => {
  const extra = context?.mcp?.extra;
  if (!extra) return 'postiz-agent';
  const headers = extra.http?.req?.headers ?? extra.requestInfo?.headers;
  const get = (k: string) => (typeof headers?.get === 'function' ? headers.get(k) : headers?.[k]);
  return extra.clientInfo?.name || get('user-agent') || 'mcp';
};

type ToolSpec<S extends z.ZodRawShape> = {
  id: string;
  title: string;
  description: string;
  input: S;
  readOnly?: boolean;
  destructive?: boolean;
  run: (input: z.infer<z.ZodObject<S>>, api: Api) => Promise<string>;
};

const defineTool = <S extends z.ZodRawShape>(spec: ToolSpec<S>) => {
  @Injectable()
  class AutoEditTool implements AgentToolInterface {
    name = spec.id;

    available() {
      return autoEditConfigured();
    }

    run() {
      return createTool({
        id: spec.id,
        description: spec.description,
        inputSchema: z.object(spec.input),
        outputSchema: z.object({ result: z.string() }),
        mcp: {
          annotations: {
            title: spec.title,
            readOnlyHint: !!spec.readOnly,
            destructiveHint: !!spec.destructive,
            idempotentHint: !!spec.readOnly,
            openWorldHint: false,
          },
        },
        execute: async (inputData: any, context: any) => {
          checkAuth(inputData, context);
          try {
            const caller = { tool: spec.id, client: clientOf(context) };
            const api: Api = (method, path, body) => autoEditCall(method, path, body, caller);
            return { result: await spec.run(inputData, api) };
          } catch (err) {
            return { result: `Error: ${err instanceof Error ? err.message : String(err)}` };
          }
        },
      });
    }
  }
  Object.defineProperty(AutoEditTool, 'name', {
    value: spec.id.charAt(0).toUpperCase() + spec.id.slice(1) + 'Tool',
  });
  return AutoEditTool;
};

// --- shared input pieces ---------------------------------------------------------
const editId = z.string().describe('Edit id (job_…) from autoeditCreateEdit / autoeditListEdits');
const renderId = z.string().describe('Render id (render_…) from autoeditRender / autoeditCreateClips / autoeditGetEdit');
const sourceRange = z
  .object({
    from_sentence: z.number().int().positive().optional().describe('First sentence id (#id in autoeditGetEdit)'),
    to_sentence: z.number().int().positive().optional().describe('Last sentence id'),
    clip: z.number().int().min(0).optional().describe('Clip index, with start_sec/end_sec'),
    start_sec: z.number().min(0).optional().describe("Seconds on that clip's own timeline"),
    end_sec: z.number().min(0).optional(),
  })
  .describe('Either from_sentence/to_sentence, or clip + start_sec + end_sec');
const outputRange = z
  .object({
    from_sentence: z.number().int().positive().optional(),
    to_sentence: z.number().int().positive().optional(),
    start_sec: z.number().min(0).optional().describe('Seconds of the FINAL video'),
    end_sec: z.number().min(0).optional(),
  })
  .describe('Part of the final cut: from_sentence/to_sentence, or start_sec/end_sec of the final video');
const toSourceRange = (r: z.infer<typeof sourceRange>) => ({
  fromSentence: r.from_sentence,
  toSentence: r.to_sentence,
  source: r.clip,
  startSec: r.start_sec,
  endSec: r.end_sec,
});
const toOutputRange = (r: z.infer<typeof outputRange>) => ({
  fromSentence: r.from_sentence,
  toSentence: r.to_sentence,
  startSec: r.start_sec,
  endSec: r.end_sec,
});
const formatShape = {
  aspect: z
    .enum(['9:16', '1:1', '4:5', '16:9', 'original'])
    .describe("9:16 TikTok/Reels/Shorts, 1:1 square, 4:5 portrait feed, 16:9 YouTube/LinkedIn, original = first clip's shape. Ask the user unless they said."),
  fit: z
    .enum(['blur', 'crop', 'contain'])
    .default('blur')
    .describe("When the picture doesn't match the format: blur (whole picture over a blurred copy, safe), crop (fill, cuts edges; no face tracking), contain (black bars)"),
  captions: z.boolean().describe('Burn in word-by-word captions (style set with autoeditSetText)'),
};
const secs = (ms?: number | null) => (ms ? `${(ms / 1000).toFixed(1)}s` : '–');

const FLOW =
  'AutoEdit flow: autoeditListVideos → autoeditCreateEdit (videos in playing order) → autoeditGetEdit until ready (transcript with sentence ids) → autoeditRenameEdit if it has no name (2–5 words from the transcript) → ' +
  'decide cuts (autoeditSetCuts: slow parts, retakes, off-topic) → optional: autoeditUpdateClips, autoeditSetEffects, autoeditSetText, autoeditSetAudio → ' +
  'ask the user for format(s) → autoeditRender (or autoeditSuggestClips + autoeditCreateClips for shorts) → autoeditGetRender until done, share the preview → ' +
  "on approval autoeditSendToMedia, then schedule with Postiz's integrationSchedulePostTool using the returned path. Nothing is published automatically.";

// --- the tools -------------------------------------------------------------------------
export const AutoeditListVideosTool = defineTool({
  id: 'autoeditListVideos',
  title: 'List editable media',
  description: `List videos (and images for watermarks) in the media library with length and size. Raw footage is uploaded to Postiz Media first. Music is taken from an MP4's soundtrack. ${FLOW}`,
  input: {
    search: z.string().max(100).optional().describe('Part of the file name'),
    kind: z.enum(['video', 'image', 'all']).optional().describe('Default video'),
  },
  readOnly: true,
  run: async ({ search, kind }, api) => {
    const q = new URLSearchParams({ kind: kind || 'video', ...(search ? { search } : {}) });
    const items = await api<any[]>('GET', `/library?${q}`);
    if (!items.length) return 'Nothing found in the media library. Ask the user to upload the footage to Postiz Media first.';
    return items
      .map((m) => `${m.id} — ${m.kind} — ${m.name}${m.durationMs ? ` — ${secs(m.durationMs)}` : ''}${m.width ? `, ${m.width}x${m.height}` : ''}${m.kind === 'video' && !m.hasAudio ? ', no audio' : ''}`)
      .join('\n');
  },
});

export const AutoeditCreateEditTool = defineTool({
  id: 'autoeditCreateEdit',
  title: 'Start a video edit',
  description: 'Start an edit of one or more library videos merged in the given order (e.g. one long take, or several short clips). Analysis (silences + word-level transcript) takes about half the footage length: poll autoeditGetEdit.',
  input: {
    video_ids: z.array(z.string()).min(1).max(20).describe('Media ids from autoeditListVideos, in playing order'),
    name: z.string().max(80).optional().describe('Short name the user will recognise, e.g. "Studio tour". If you only learn the topic from the transcript, use autoeditRenameEdit then.'),
  },
  run: async ({ video_ids, name }, api) => {
    const e = await api<any>('POST', '/edits', { videoIds: video_ids, name });
    return `Started edit ${e.id} with ${e.sources.length} video(s). Call autoeditGetEdit in a minute.`;
  },
});

export const AutoeditListEditsTool = defineTool({
  id: 'autoeditListEdits',
  title: 'List video edits',
  description: 'Recent video edits with status, length and number of renders.',
  input: {},
  readOnly: true,
  run: async (_i, api) => {
    const list = await api<any[]>('GET', '/edits');
    if (!list.length) return 'No edits yet.';
    return list
      .map((e) => `${e.id} — ${e.name || e.opening || 'unnamed'} — ${e.createdAt.slice(0, 16).replace('T', ' ')} — ${e.status} — ${e.names.length} clip(s) ${secs(e.sourceDurationMs)} → ${secs(e.durationMs)} — ${e.renders} render(s)`)
      .join('\n');
  },
});

export const AutoeditGetEditTool = defineTool({
  id: 'autoeditGetEdit',
  title: 'Get a video edit',
  description: "Status, clips, all settings, the transcript as numbered sentences (clip times and final-video times; flags: filler, retake-of-N = probably a failed attempt at sentence N) and renders. Use the sentence ids in the other tools.",
  input: { edit_id: editId },
  readOnly: true,
  run: async ({ edit_id }, api) => (await api<any>('GET', `/edits/${edit_id}?describe=1`)).text,
});

export const AutoeditRenameEditTool = defineTool({
  id: 'autoeditRenameEdit',
  title: 'Name an edit',
  description: "Give an edit a short descriptive name (2–5 words, from what the transcript is about) so the user recognises it in the editor's list. Name edits that have none. A name the user chose is kept unless they asked you to change it.",
  input: {
    edit_id: editId,
    name: z.string().min(1).max(80),
    user_asked: z.boolean().optional().describe('true only if the user asked for this rename'),
  },
  run: async ({ edit_id, name, user_asked }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/name`, { name, userAsked: !!user_asked });
    return `Named "${e.name}".`;
  },
});

export const AutoeditUpdateClipsTool = defineTool({
  id: 'autoeditUpdateClips',
  title: 'Reorder / add / remove / trim clips',
  description: 'Set the full clip list of an edit: new order, added videos (media ids), removed ones (leave them out), and trims (keep only part of a clip). Cuts and effects follow their video. New videos are analyzed: poll autoeditGetEdit.',
  input: {
    edit_id: editId,
    video_ids: z.array(z.string()).min(1).max(20).describe('Full new order: media ids, or "clip:<index>" for a clip already in the edit'),
    trims: z
      .array(z.object({ clip: z.number().int().min(0).describe('Index in the NEW order'), start_sec: z.number().min(0).optional(), end_sec: z.number().min(0).optional() }))
      .optional()
      .describe('Trims by new position; a trim without start/end clears it'),
  },
  run: async ({ edit_id, video_ids, trims }, api) => {
    await api('POST', `/edits/${edit_id}/clips`, {
      videoIds: video_ids,
      trims: (trims || []).map((t) => ({ clip: t.clip, startSec: t.start_sec, endSec: t.end_sec })),
    });
    return 'Updating the clips (new videos are being analyzed). Call autoeditGetEdit until it is ready.';
  },
});

/** The "Final video" line and the settings block of autoeditGetEdit's text. */
const summary = (text: string) => {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith('Final video'));
  const end = lines.findIndex((l, i) => i > start && l.startsWith('Transcript'));
  return start < 0 ? '' : lines.slice(start, end < 0 ? start + 14 : end).join('\n').trim();
};

export const AutoeditSetCutsTool = defineTool({
  id: 'autoeditSetCuts',
  title: 'Decide what to cut',
  description: 'Editorial cuts. Each field replaces its previous value. remove_sentences: full list of sentence ids to cut (slow parts, retakes, off-topic; [] restores all). cut_ranges: parts inside sentences (seconds on a clip). max_pause_ms: pauses longer are shortened (default 500; 250–350 for snappy shorts). remove_fillers: um/uh (default true).',
  input: {
    edit_id: editId,
    remove_sentences: z.array(z.number().int().positive()).optional(),
    cut_ranges: z.array(z.object({ clip: z.number().int().min(0), start_sec: z.number().min(0), end_sec: z.number().min(0) })).optional(),
    max_pause_ms: z.number().int().min(100).max(5000).optional(),
    remove_fillers: z.boolean().optional(),
  },
  run: async ({ edit_id, remove_sentences, cut_ranges, max_pause_ms, remove_fillers }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/cuts?describe=1`, {
      removeSentences: remove_sentences,
      cutRanges: cut_ranges?.map((r) => ({ source: r.clip, startSec: r.start_sec, endSec: r.end_sec })),
      maxPauseMs: max_pause_ms,
      removeFillers: remove_fillers,
    });
    return `Cuts saved.\n${summary(e.text)}`;
  },
});

export const AutoeditSetEffectsTool = defineTool({
  id: 'autoeditSetEffects',
  title: 'Speed, zoom, mute',
  description: 'Effects; each group passed replaces its previous value ([] clears). speed: play parts faster/slower (0.5–3). zoom: punch-in — "alternate" zooms every other piece (lively talking-head shorts), "ranges" only the given parts, "off". mute: silence parts (picture stays).',
  input: {
    edit_id: editId,
    speed: z.array(sourceRange.extend({ factor: z.number().min(0.5).max(3) })).optional(),
    zoom: z
      .object({ mode: z.enum(['off', 'alternate', 'ranges']), amount: z.number().min(1.05).max(1.5).optional().describe('Default 1.15'), ranges: z.array(sourceRange).optional() })
      .optional(),
    mute: z.array(sourceRange).optional(),
  },
  run: async ({ edit_id, speed, zoom, mute }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/effects?describe=1`, {
      speed: speed?.map((r) => ({ ...toSourceRange(r), factor: r.factor })),
      zoom: zoom ? { mode: zoom.mode, amount: zoom.amount, ranges: zoom.ranges?.map(toSourceRange) } : undefined,
      mute: mute?.map(toSourceRange),
    });
    return `Effects saved.\n${summary(e.text)}`;
  },
});

export const AutoeditSetTextTool = defineTool({
  id: 'autoeditSetText',
  title: 'Title card, text, captions, watermark',
  description: 'Text and branding; each field passed replaces its previous value. title_card: opening card (null removes). overlays: timed text (at a sentence or a second of the final video; [] clears). caption_preset: bold-yellow (default, big caps, yellow word), clean-white, boxed, neon-green, minimal — caption_style tweaks on top. watermark: an image from the library (null removes).',
  input: {
    edit_id: editId,
    title_card: z
      .object({ text: z.string().min(1).max(200), seconds: z.number().min(1).max(10).default(2), background: z.string().default('#000000').describe('#RRGGBB'), color: z.string().default('#FFFFFF') })
      .nullable()
      .optional(),
    overlays: z
      .array(
        z.object({
          text: z.string().min(1).max(120),
          at_sentence: z.number().int().positive().optional(),
          at_sec: z.number().min(0).optional().describe('Second of the final video'),
          seconds: z.number().min(0.5).max(30).default(3),
          position: z.enum(['top', 'middle', 'bottom']).default('top'),
          size: z.enum(['small', 'medium', 'large']).default('medium'),
        })
      )
      .optional(),
    caption_preset: z.enum(['bold-yellow', 'clean-white', 'boxed', 'neon-green', 'minimal']).optional(),
    caption_style: z
      .object({
        font: z.enum(['montserrat', 'inter', 'bebas']).optional(),
        size_pct: z.number().min(3).max(14).optional().describe('% of the frame'),
        color: z.string().optional(),
        highlight_color: z.string().optional().describe('Colour of the word being spoken'),
        position: z.enum(['top', 'middle', 'bottom']).optional(),
        box: z.boolean().optional(),
        uppercase: z.boolean().optional(),
        max_words: z.number().int().min(1).max(12).optional().describe('Words per caption line'),
      })
      .optional(),
    watermark: z
      .object({
        media_id: z.string().describe('Image from autoeditListVideos kind=image'),
        position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']).optional(),
        opacity: z.number().min(0.05).max(1).optional(),
        scale_pct: z.number().min(5).max(40).optional().describe('Width as % of the frame'),
      })
      .nullable()
      .optional(),
  },
  run: async (i, api) => {
    const c = i.caption_style;
    const e = await api<any>('POST', `/edits/${i.edit_id}/text?describe=1`, {
      titleCard: i.title_card === undefined ? undefined : i.title_card,
      overlays: i.overlays?.map((o) => ({ text: o.text, atSentence: o.at_sentence, atSec: o.at_sec, seconds: o.seconds, position: o.position, size: o.size })),
      captionPreset: i.caption_preset,
      captionStyle: c
        ? { font: c.font, sizePct: c.size_pct, color: c.color, highlightColor: c.highlight_color, position: c.position, box: c.box, uppercase: c.uppercase, maxWords: c.max_words }
        : undefined,
      watermark:
        i.watermark === undefined ? undefined : i.watermark === null ? null : { mediaId: i.watermark.media_id, position: i.watermark.position, opacity: i.watermark.opacity, scalePct: i.watermark.scale_pct },
    });
    return `Text saved.\n${summary(e.text)}`;
  },
});

export const AutoeditSetAudioTool = defineTool({
  id: 'autoeditSetAudio',
  title: 'Background music, loudness',
  description: "Audio. music: the soundtrack of a library MP4 (Postiz Media takes images and MP4 only, so songs are uploaded as MP4), looped, volume 0–1 (default 0.25), duck = quieter under speech (default true); null removes. normalize: loudness to −14 LUFS for social media (default on).",
  input: {
    edit_id: editId,
    music: z.object({ media_id: z.string(), volume: z.number().min(0).max(1).optional(), duck: z.boolean().optional() }).nullable().optional(),
    normalize: z.boolean().optional(),
  },
  run: async ({ edit_id, music, normalize }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/audio?describe=1`, {
      music: music === undefined ? undefined : music === null ? null : { mediaId: music.media_id, volume: music.volume, duck: music.duck },
      normalize,
    });
    return `Audio saved.\n${summary(e.text)}`;
  },
});

export const AutoeditSuggestClipsTool = defineTool({
  id: 'autoeditSuggestClips',
  title: 'Suggest highlight clips',
  description: 'Candidate highlights for short clips from the current cut (runs of sentences dense with speech, no retakes, ending on a full sentence). A starting point: check the transcript and adjust, then autoeditCreateClips.',
  input: {
    edit_id: editId,
    count: z.number().int().min(1).max(10).optional().describe('Default 5'),
    min_sec: z.number().min(3).max(180).optional().describe('Default 15'),
    max_sec: z.number().min(3).max(180).optional().describe('Default 60'),
  },
  readOnly: true,
  run: async ({ edit_id, count, min_sec, max_sec }, api) => {
    const q = new URLSearchParams(Object.entries({ count, minSec: min_sec, maxSec: max_sec }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    const { suggestions } = await api<any>('GET', `/edits/${edit_id}/suggest-clips?${q}`);
    if (!suggestions.length) return 'No candidates of that length — try other min/max seconds.';
    return suggestions
      .map((s: any, n: number) => `${n + 1}. sentences #${s.fromSentence}–#${s.toSentence}, ${s.startSec}–${s.endSec}s (${s.seconds}s), score ${s.score}: "${s.preview}"`)
      .join('\n');
  },
});

export const AutoeditRenderTool = defineTool({
  id: 'autoeditRender',
  title: 'Render the edit',
  description: 'Render the current cut with all settings, or only a range of it. Ask the user which format(s) first unless they said; call once per format. Then poll autoeditGetRender.',
  input: { edit_id: editId, ...formatShape, range: outputRange.optional(), label: z.string().max(80).optional() },
  run: async ({ edit_id, aspect, fit, captions, range, label }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/renders`, { aspect, fit, captions, range: range ? toOutputRange(range) : undefined, label });
    return `Render ${e.render.id} queued (${e.render.width}x${e.render.height}, ${secs(e.render.durationMs)}). Poll autoeditGetRender in ~30 seconds.`;
  },
});

export const AutoeditCreateClipsTool = defineTool({
  id: 'autoeditCreateClips',
  title: 'Make several short clips',
  description: 'Render several clips (parts of the final cut) in one call, e.g. from autoeditSuggestClips. Clips get captions/overlays/watermark/music but no title card.',
  input: {
    edit_id: editId,
    ...formatShape,
    clips: z.array(outputRange.extend({ label: z.string().max(80).optional() })).min(1).max(10),
  },
  run: async ({ edit_id, aspect, fit, captions, clips }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/clip-renders`, {
      aspect,
      fit,
      captions,
      clips: clips.map((c) => ({ range: toOutputRange(c), label: c.label })),
    });
    return `Queued ${e.renders.length} clip(s):\n${e.renders.map((r: any) => `${r.id} ${r.label ? `"${r.label}" ` : ''}${secs(r.durationMs)}`).join('\n')}\nPoll autoeditGetRender for each.`;
  },
});

export const AutoeditGetRenderTool = defineTool({
  id: 'autoeditGetRender',
  title: 'Render progress and preview',
  description: 'Progress of a render; when done, a preview link (valid a week) to share with the user and a thumbnail link.',
  input: { edit_id: editId, render_id: renderId },
  readOnly: true,
  run: async ({ edit_id, render_id }, api) => {
    const e = await api<any>('GET', `/edits/${edit_id}`);
    const r = e.renders.find((x: any) => x.id === render_id);
    if (!r) return `No render ${render_id} in this edit.`;
    const head = `${r.id}: ${r.kind === 'clip' ? `clip ${r.label ? `"${r.label}" ` : ''}` : ''}${r.aspect} ${r.fit}${r.captions ? ' +captions' : ''} — ${r.status}`;
    if (r.status === 'failed') return `${head}: ${r.error}`;
    if (r.status !== 'done') return `${head} ${r.progress}%`;
    return `${head}, ${r.width}x${r.height}, ${secs(r.durationMs)}\nPreview: ${r.previewUrl}\nThumbnail (at ${r.thumbnailAtSec ?? '?'}s): ${r.thumbUrl}${r.postiz ? '\nAlready in Postiz Media.' : '\nWhen the user approves: autoeditSendToMedia.'}`;
  },
});

export const AutoeditSetThumbnailTool = defineTool({
  id: 'autoeditSetThumbnail',
  title: 'Choose the thumbnail frame',
  description: 'Make the thumbnail of a finished render from a chosen second of it.',
  input: { edit_id: editId, render_id: renderId, at_sec: z.number().min(0) },
  run: async ({ edit_id, render_id, at_sec }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/renders/${render_id}/thumbnail`, { atSec: at_sec });
    const r = e.renders.find((x: any) => x.id === render_id);
    return `Thumbnail set to ${at_sec}s: ${r?.thumbUrl}`;
  },
});

export const AutoeditGetTranscriptTool = defineTool({
  id: 'autoeditGetTranscript',
  title: 'Transcript / subtitles of the final cut',
  description: 'Transcript of the final cut (or of one clip render) as SRT or VTT subtitles or plain text, times matching the rendered video. Plain text is handy for writing the post caption.',
  input: { edit_id: editId, format: z.enum(['srt', 'vtt', 'txt']).optional().describe('Default srt'), render_id: renderId.optional() },
  readOnly: true,
  run: async ({ edit_id, format, render_id }, api) => {
    const q = new URLSearchParams({ format: format || 'srt', ...(render_id ? { renderId: render_id } : {}) });
    const t = await api<any>('GET', `/edits/${edit_id}/transcript?${q}`);
    const body = t.content.length > 15000 ? `${t.content.slice(0, 15000)}\n… (truncated, full file at the link)` : t.content;
    return `File: ${t.link}\n\n${body}`;
  },
});

export const AutoeditSendToMediaTool = defineTool({
  id: 'autoeditSendToMedia',
  title: 'Add a render to Media',
  description: "Upload a finished render (optionally its thumbnail too) to the Postiz media library. Returns the media path: pass it to integrationSchedulePostTool to schedule or draft a post. Only after the user approved the preview.",
  input: { edit_id: editId, render_id: renderId, include_thumbnail: z.boolean().optional() },
  run: async ({ edit_id, render_id, include_thumbnail }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/renders/${render_id}/postiz`, { includeThumbnail: !!include_thumbnail });
    const s = e.sent;
    return `In Postiz Media.\nVideo: id ${s.media.mediaId}, path ${s.media.path}${s.thumbnail ? `\nThumbnail: id ${s.thumbnail.mediaId}, path ${s.thumbnail.path}` : ''}\nTo post it, use integrationSchedulePostTool with this path as the attachment.`;
  },
});

export const AutoeditDuplicateEditTool = defineTool({
  id: 'autoeditDuplicateEdit',
  title: 'Duplicate an edit',
  description: 'Copy an edit (clips, transcript, cuts, effects, text, audio) without its renders — e.g. to try a different version.',
  input: { edit_id: editId },
  run: async ({ edit_id }, api) => {
    const e = await api<any>('POST', `/edits/${edit_id}/duplicate`);
    return `Copied to ${e.id}.`;
  },
});

export const AutoeditDeleteTool = defineTool({
  id: 'autoeditDelete',
  title: 'Delete an edit or a render',
  description: 'Delete a render (with render_id) or a whole edit and its renders (without). Files already added to Postiz Media stay there. Confirm with the user first.',
  input: { edit_id: editId, render_id: renderId.optional() },
  destructive: true,
  run: async ({ edit_id, render_id }, api) => {
    if (render_id) {
      await api('POST', `/edits/${edit_id}/renders/${render_id}/delete`);
      return `Deleted render ${render_id}.`;
    }
    await api('POST', `/edits/${edit_id}/delete`);
    return `Deleted edit ${edit_id}.`;
  },
});

export const autoEditToolList = [
  AutoeditListVideosTool,
  AutoeditCreateEditTool,
  AutoeditListEditsTool,
  AutoeditGetEditTool,
  AutoeditRenameEditTool,
  AutoeditUpdateClipsTool,
  AutoeditSetCutsTool,
  AutoeditSetEffectsTool,
  AutoeditSetTextTool,
  AutoeditSetAudioTool,
  AutoeditSuggestClipsTool,
  AutoeditRenderTool,
  AutoeditCreateClipsTool,
  AutoeditGetRenderTool,
  AutoeditSetThumbnailTool,
  AutoeditGetTranscriptTool,
  AutoeditSendToMediaTool,
  AutoeditDuplicateEditTool,
  AutoeditDeleteTool,
];
