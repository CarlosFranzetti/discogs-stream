# MEMORY STATE — Discogs Stream

> Current state only. Where things go:
> - **State** (what is true now, what is deployed, what needs a human) goes in this file. Edit it in place; keep it under about 90 lines.
> - **Plans** (backlog, decisions, roadmap, ideas) go in `FUTURE.md`.
> - **Finished-session detail** goes in `docs/HISTORY.md`. Add a dated entry there at the end of a session, never edit or delete old ones, then replace the oldest of the three summaries below.

## Current state (last updated 2026-11-30)

- **Master and prod**: Carlos merged PR #23 on 2026-11-29/30. `origin/master` is `71a555a` (merge of `claude/check-out-jkrunj`). Vercel production is READY on `71a555a` (`dpl_65AUQixFVTKKhiaejY3d8LNpyPSb`) at https://discogs-stream.vercel.app. Live: virtualized playlist, user playlists, demo crate, `/links`, filter rail and picker, playlist editor, play in order.
- **Branch**: `claude/check-out-jkrunj` was restarted from master and has two commits, pushed, NOT merged, NOT deployed: `bd55352` (Discogs load fixes) and `9719e15` (desktop workspace, Decks, Collection / Wantlist source switch). Merging ships the frontend and, through CI, `discogs-public` and `track-cache`.
- **Prod edge functions**: CI deployed `invidious-audio` v9 and `yt-dlp-audio` v9 on the merge (`verify_jwt` true on both). `youtube-search` v16, `track-cache` v15, `discogs-public` v17; the last two do NOT yet include this session's changes.
- **Direct audio does not work in production**: logs of 2026-11-30 00:03 UTC show every `invidious-audio` call returning 502 (every Invidious and Piped instance failed: 403, 530, 500, 502, one TLS mismatch). `yt-dlp-audio` returns 501 by design. The `<audio>` engine never engages, the pitch fader stays inactive, and the client stops probing after three failures per session. Decks v1 is therefore a volume mixer on YouTube iframes with pitch locked.
- **Health** on the branch: 96 tests passing across 9 files, typecheck (`npm run typecheck`) 0 errors, lint 0 errors / 13 warnings, build OK.
- **Verification limits**: the branch was driven in headless Chromium against the live backend, but YouTube answers every embed with "Video unavailable" in the sandbox, so no audible playback was tested (deck play, scrub, nudge, two streams at once, fallback to another upload). Not tried on a real Mac trackpad, in Safari or on a real iPhone.
- **Supabase side**: hardening deployed and live-verified 2026-07-17 (RLS migration synced, 401 guards checked against prod). Weekly rescan runs by pg_cron `0 4 * * 0`.

## Deployment facts that bite

- **verify_jwt**: `invidious-audio` and `yt-dlp-audio` must stay `verify_jwt = true` (deployed setting; `config.toml` now matches). Other functions are `false`. A bare `supabase functions deploy` with no name would flip them, so always deploy functions BY NAME.
- **Edge functions deploy through CI**: `.github/workflows/deploy-edge-functions.yml`. A push to master touching `supabase/functions/**` deploys only the changed function directories; a manual run takes space-separated names. A `_shared` change only emits a warning. It needs the repo secret `SUPABASE_ACCESS_TOKEN`. MCP deploys from remote sessions fail with "requires approval".
- **Master is production**: every push to master auto-deploys the frontend to production on Vercel (Git integration). Merging `claude/check-out-jkrunj` therefore ships the frontend and, through CI, `discogs-public` and `track-cache`.
- **No playback in the cloud dev sandbox**: YouTube embeds answer "Video unavailable" there, so playback can only be verified on a real device.
- **Preview URLs need a Vercel login**: branch preview deployments are not publicly viewable. The local `vercel` CLI token was recorded as expired (`vercel login` needed for manual deploys).
- **Typecheck**: use `npm run typecheck` (`tsc -p tsconfig.app.json`). Bare `tsc --noEmit` checks nothing because the root tsconfig has `files: []`.

## Open items needing a human

- Merge `claude/check-out-jkrunj` to ship the Discogs load fixes (CI deploys `discogs-public` and `track-cache`), then watch the function logs: 429/502 should replace the 500s, and any `track-cache ... db_error:` line names the real cause (details in `FUTURE.md`).
- Try Decks and the desktop workspace on a real Mac with a trackpad (and Safari for the vertical faders).
- Try the playlist panel on a real iPhone: drag reorder in the editor, and the facet picker with the keyboard open.
- Rotate the Discogs consumer secret (exposed briefly on 2026-07-17 through `pagination.urls`; the leak itself is fixed).
- Set a dedicated `SESSION_SECRET` on the edge functions (currently falls back to the service-role key).
- Rebuild the Chrome extension locally (`npm run build:extension`, reload) to pick up the 2026-07-17 panel fixes (last recorded as pending; unverified whether done since).

## Last 3 sessions (newest first; full detail in `docs/HISTORY.md`)

- **2026-11-30** — Carlos merged PR #23 (`71a555a`). Direct audio answered: it does not work in production (every instance fails). Two commits on the restarted branch, not merged: `bd55352` fixes the Discogs load (header auth, one prioritised request queue, 429 handling, `track-cache` dedupe and error checks) and `9719e15` adds the desktop workspace, Decks v1 and the source switch. 96 tests; no audible playback verified.
- **2026-11-29** — Roadmap consolidated in `FUTURE.md` (release order, phases F to H, new B / D / E items) at Carlos's request; no code changed. Work paused, waiting on his go-ahead to merge.
- **2026-11-21 (second session)** — Playlist-panel second pass (`763e32a`): facet rail and picker (`src/lib/facets.ts`), playlist editor with reorder, move-to-position, undo and running set length, play in the playlist's own order, and a `usePlayer` fix so the current track stays put when the playlist changes. 58 tests, typecheck clean; not tested on a real iPhone.

## Pointers

- `FUTURE.md` — backlog, pending decisions, Decks mode, roadmap, ideas.
- `docs/HISTORY.md` — complete engineering log and superseded suggestion lists.
- `PRD.md` product requirements · `CLAUDE.md` architecture guide · `docs/CODEBASE-FUNCTIONS.md` function reference · `LOOPY.md` loop playbook.
