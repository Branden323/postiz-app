# AutoEdit fork of Postiz

This fork (branch `autoedit`) adds a video **Editor** page to Postiz. The editing
itself happens in the AutoEdit service (`~/Development/Remotion/autoedit`):
transcription, cutting pauses / filler words / chosen sentences, rendering with
captions, and adding the result to Media. Postiz only gets the page and a small
proxy, so the browser talks to Postiz alone, with your Postiz login.

```
browser ─► Postiz /editor (this fork) ─► Postiz backend /autoedit/* ─► AutoEdit service /service/api/*
```

## Bots: one MCP for editing and posting

Bots connect to **Postiz's own MCP** and get Postiz's tools (channels,
scheduling, media, analytics) **plus 19 `autoedit*` editing tools**:

| Tool | What it does |
|---|---|
| `autoeditListVideos` | videos (and images for watermarks) in Media, with length/size; describes the whole flow |
| `autoeditCreateEdit` | start an edit from videos in playing order (analysis: silences + word transcript) |
| `autoeditListEdits` / `autoeditGetEdit` | edits; status, clips, settings, numbered transcript with final-video times |
| `autoeditRenameEdit` | name an edit (a name the user chose is kept unless they ask) |
| `autoeditUpdateClips` | reorder / add / remove / trim clips (cuts follow their video) |
| `autoeditSetCuts` | cut sentences (slow parts, retakes), ranges, pause length, filler words |
| `autoeditSetEffects` | speed ranges, punch-in zoom (alternate / ranges), mute ranges |
| `autoeditSetText` | title card, timed text overlays, caption preset + style, watermark |
| `autoeditSetAudio` | background music (an MP4's soundtrack, ducked under speech), loudness −14 LUFS |
| `autoeditSuggestClips` / `autoeditCreateClips` | highlight candidates; several short clips in one call |
| `autoeditRender` / `autoeditGetRender` | render the cut (or a range) in 9:16 / 1:1 / 4:5 / 16:9 / original; preview link |
| `autoeditSetThumbnail` | thumbnail from any second |
| `autoeditGetTranscript` | SRT / VTT / text of the final cut |
| `autoeditSendToMedia` | add the render (+ thumbnail) to Media → path for `integrationSchedulePostTool` |
| `autoeditDuplicateEdit` / `autoeditDelete` | copy an edit; delete an edit or render |

Connecting:

- **Claude Code / Desktop**: `https://postiz.mytonnelz.com/api/mcp/<Postiz API key>`
  (Settings → Developers → Public API), e.g.
  `claude mcp add --transport http postiz https://postiz.mytonnelz.com/api/mcp/<key>`
- **claude.ai / ChatGPT**: add `https://postiz.mytonnelz.com/mcp-oauth-dynamic` as a custom connector and sign in with your Postiz account.

Postiz Media accepts images and MP4 only, so background music is uploaded as an MP4 (a song with a still image).

## What the fork changes

New files (no conflicts when updating):

- `apps/backend/src/api/routes/autoedit.controller.ts` — forwards `/autoedit/*` to AutoEdit with a service token
- `apps/frontend/src/app/(app)/(site)/editor/page.tsx` — the `/editor` route
- `apps/frontend/src/components/new-layout/layout.editor.component.tsx`
- `apps/frontend/src/components/autoedit/*` — the editor UI
- `libraries/nestjs-libraries/src/chat/tools/autoedit/*` — the 19 MCP tools + the client for the AutoEdit service
- `.github/workflows/build-autoedit.yml` — builds the image (arm64) on every push to `autoedit`
- `AUTOEDIT.md` — this file

Small insertions in upstream files (marked `AutoEdit (fork addition)`):

- `apps/backend/src/api/api.module.ts` — registers `AutoEditController`
- `libraries/nestjs-libraries/src/chat/tools/tool.list.ts` — adds the `autoedit*` tools to the MCP / Agent
- `apps/frontend/src/components/layout/top.menu.tsx` — the **Editor** sidebar item
- `apps/frontend/src/components/media/media.component.tsx` — the **✂ Edit** button on video tiles in Media

## Configuration (Postiz container)

| Variable | Value |
|---|---|
| `AUTOEDIT_INTERNAL_URL` | `http://autoedit:8000` (AutoEdit on the shared `web` network) |
| `AUTOEDIT_SERVICE_TOKEN` | same secret as `POSTIZ_SERVICE_TOKEN` in AutoEdit's `autoedit/.env` |

Without them the Editor page shows "The video editor is not configured"; the rest of Postiz is unaffected.

## Building

Every push to `autoedit` runs **Build AutoEdit image** on GitHub Actions and
pushes `ghcr.io/branden323/postiz-app:autoedit` and `:autoedit-<short sha>`.
The Postiz compose file pins an `autoedit-<sha>` tag; bump it to deploy.

## Updating to a new Postiz release

```sh
cd ~/Development/postiz-app
git fetch upstream --tags
git checkout autoedit
git merge vX.Y.Z            # the new upstream release tag
# resolve conflicts, if any — only the four files above can conflict
git push                    # builds a new image
```

Then in `~/Development/postiz/docker-compose.yaml` set the new
`ghcr.io/branden323/postiz-app:autoedit-<sha>` and `docker compose up -d postiz`.

## Rolling back to stock Postiz

Set the image back to `ghcr.io/gitroomhq/postiz-app:latest` and
`docker compose up -d postiz`. Nothing in the database depends on the fork.
