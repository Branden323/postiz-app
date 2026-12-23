# AutoEdit fork of Postiz

This fork (branch `autoedit`) adds a video **Editor** page to Postiz. The editing
itself happens in the AutoEdit service (`~/Development/Remotion/autoedit`):
transcription, cutting pauses / filler words / chosen sentences, rendering with
captions, and adding the result to Media. Postiz only gets the page and a small
proxy, so the browser talks to Postiz alone, with your Postiz login.

```
browser ─► Postiz /editor (this fork) ─► Postiz backend /autoedit/* ─► AutoEdit service /service/api/*
```

## What the fork changes

New files (no conflicts when updating):

- `apps/backend/src/api/routes/autoedit.controller.ts` — forwards `/autoedit/*` to AutoEdit with a service token
- `apps/frontend/src/app/(app)/(site)/editor/page.tsx` — the `/editor` route
- `apps/frontend/src/components/new-layout/layout.editor.component.tsx`
- `apps/frontend/src/components/autoedit/*` — the editor UI
- `.github/workflows/build-autoedit.yml` — builds the image (arm64) on every push to `autoedit`
- `AUTOEDIT.md` — this file

Small insertions in upstream files (marked `AutoEdit (fork addition)`):

- `apps/backend/src/api/api.module.ts` — registers `AutoEditController`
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
# resolve conflicts, if any — only the three files above can conflict
git push                    # builds a new image
```

Then in `~/Development/postiz/docker-compose.yaml` set the new
`ghcr.io/branden323/postiz-app:autoedit-<sha>` and `docker compose up -d postiz`.

## Rolling back to stock Postiz

Set the image back to `ghcr.io/gitroomhq/postiz-app:latest` and
`docker compose up -d postiz`. Nothing in the database depends on the fork.
