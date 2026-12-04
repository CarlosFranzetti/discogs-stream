# MEMORY STATE — Discogs Stream

> Current state only. Where things go:
> - **State** (what is true now, what is deployed, what needs a human) goes in this file. Edit it in place; keep it under about 90 lines.
> - **Plans** (backlog, decisions, roadmap, ideas) go in `FUTURE.md`.
> - **Finished-session detail** goes in `docs/HISTORY.md`. Add a dated entry there at the end of a session, never edit or delete old ones, then replace the oldest of the three summaries below.

## Current state (last updated 2026-12-04)

- **Master and prod**: `origin/master` is `71a555a` (merge of PR #23, 2026-11-29/30). Vercel production is READY on it at https://discogs-stream.vercel.app. Live: virtualized playlist, user playlists, demo crate, `/links`, filter rail and picker, playlist editor, play in order.
- **Branch**: `claude/check-out-jkrunj` is ahead of master with the Discogs load fixes (`bd55352`), the desktop workspace, Decks v1 and source switch (`9719e15`), the Claude Code setup (`cc069d5`, `21aaa39`), research files, a review round (`1624f7d`, `40e5a3a`, `9ce7751`, `96b0e31`, `206e222`) and a second review pass (`3dbb75c`, `3bf50cc`). NOT merged, NOTHING of it is live. Merging ships the frontend and, through CI, these function directories: `discogs-api`, `discogs-auth`, `discogs-public`, `invidious-audio`, `track-cache`, `youtube-rescan-weekly`, `youtube-search`, `yt-dlp-audio`.
- **Review round (branch)**: nine agents (3 research, 6 review) found problems in the player, track lookup, cloud saving, background verifier, decks and desktop, library data, and edge functions / workflows; all are fixed on the branch (detail in `docs/HISTORY.md` 2026-12-04). A second pass (three reviewers over the fix commits) found no path where a playing video is replaced, stopped or skipped; it found edge cases in cloud load, the saver, `usePlayer`, `YouTubePlayer`, the verifier, playlists, decks, the CSV parser and the sign-in callback, all fixed (`3dbb75c`, `3bf50cc`). Checked by tests and headless Chromium only.
- **Not applied**: the migration `supabase/migrations/20261204000000_rescan_log_service_role_only.sql`. The owner must apply it. The detailed security report is kept outside the repository.
- **New function secret**: `DISCOGS_CALLBACK_ORIGINS` (extra allowed sign-in callback origins). The callback must be one of the app's exact origins and there is no pattern for preview deployments, so a preview needs its exact origin listed here to complete Discogs sign-in. Not set anywhere yet.
- **Prod edge functions** (versions as last recorded, before this branch): `invidious-audio` v9 and `yt-dlp-audio` v9 (`verify_jwt` true), `youtube-search` v16, `track-cache` v15, `discogs-public` v17. None of the branch's function changes are deployed or have been run; they type-check with Deno except one error on a line not touched this session (`youtube-search` yt-dlp tier, `child.stderrOutput`).
- **Direct audio does not work in production**: every `invidious-audio` call returned 502 on 2026-11-30 (every Invidious and Piped instance failed); `yt-dlp-audio` returns 501 by design. The `<audio>` engine never engages, the pitch fader stays inactive, the client stops probing after three failures. Decks are a volume mixer on YouTube iframes with pitch locked.
- **Health on the branch**: `npm test` 251 tests in 20 files pass; `tsc` clean (`npm run typecheck`); `npm run lint` 0 errors, 12 warnings; `npm run build` passes, main chunk 427 kB / 135 kB gzip (was 399 / 126 before this review work). `npm audit fix` could not be run (npm stops with an internal error in this checkout); the lockfile is untouched and 14 advisories (1 critical, 7 high, 6 moderate, all build tooling) remain.
- **Verified in headless Chromium** (phone 390x844, desktop 1440x900, backend blocked): queue panel, source switch, playlist editor with missing tracks, "Remove missing" and Undo, the cloud-save warning, decks surviving Crate to Decks, hiding the workspace and a resize to 900px (same iframe element, same loaded track, "Decks live" button), automatic skipping stopping after three unreachable searches with its message and no track marked non-working. With the live backend (demo crate) the first track resolved an id.
- **NOT verified**: audible playback and real YouTube error handling (embeds answer "Video unavailable" in the sandbox); anything on a real iPhone; Discogs sign-in against the changed function; the sync path against a real account; Firefox keeping a hidden iframe playing; any deployed edge function change.
- **Supabase side**: hardening deployed and live-verified 2026-07-17. Weekly rescan runs by pg_cron `0 4 * * 0`.

## Deployment facts that bite

- **verify_jwt**: `invidious-audio` and `yt-dlp-audio` must stay `verify_jwt = true` (`config.toml` matches). Other functions are `false`. A bare `supabase functions deploy` would flip them, so deploy BY NAME (the `guard-bash.mjs` hook blocks the bare form).
- **Edge functions deploy through CI**: `.github/workflows/deploy-edge-functions.yml`. A push to master touching `supabase/functions/**` deploys only the changed function directories; a manual run takes space-separated names. A `_shared` change only emits a warning. Needs the repo secret `SUPABASE_ACCESS_TOKEN`. MCP deploys from remote sessions fail with "requires approval". Workflows now have read-only permissions.
- **Master is production**: every push to master auto-deploys the frontend on Vercel. Merging this branch ships the frontend and the eight function directories listed above.
- **Sign-in callback**: exact-origin match, no patterns; extra origins only through `DISCOGS_CALLBACK_ORIGINS`. The deploy workflow skips files directly under `supabase/functions/`.
- **Migrations are not applied by CI**: apply by hand (see "Not applied").
- **No playback in the cloud dev sandbox**: YouTube embeds answer "Video unavailable" there; playback is verified only on a real device.
- **Preview URLs need a Vercel login**. The local `vercel` CLI token was recorded as expired.
- **Typecheck**: `npm run typecheck`. Bare `tsc --noEmit` checks nothing (root tsconfig has `files: []`).
- **Claude Code setup**: `.claude/settings.json` guard hooks (`guard-bash.mjs`: function deploy with no name, CLI production deploys; `guard-files.mjs`: lockfiles and `.env*` except `.env.example`; self-test `node .claude/hooks/test-guards.mjs`), skills `browser-check`, `prod-check`, `wrap-up`, sub-agents `researcher`, `docs-keeper`, `mobile-ux-auditor`, `code-reviewer`, `security-reviewer`. `CLAUDE.md` holds the always-apply rules; area guidance is in `.claude/rules/*.md`. A cloud environment named `discogs-stream` exists (limited network, setup script `npm ci`), so sessions on it start with dependencies installed.

## Open items needing a human

- Merge `claude/check-out-jkrunj` (then watch function logs: 429/502 instead of 500 for Discogs lookups; any `track-cache ... db_error:` line names the cause; check that Discogs sign-in still completes).
- Apply the `rescan_log` migration.
- Set `DISCOGS_CALLBACK_ORIGINS` to the exact origin of any preview or other local port that must sign in.
- Decide whether "Start Listening" should start playback by itself (`FUTURE.md` I14; needs a real iPhone check).
- Real-device checks: playlist panel on a real iPhone (drag reorder, facet picker with keyboard open); desktop workspace and Decks on a real Mac with trackpad and Safari; audible playback; Firefox with a hidden iframe.
- Answer the SoundCloud questions in `docs/research/2026-11-30/soundcloud-mixes.md` (B18).
- Decide on the pitch experiment (A6, `docs/research/2026-11-30/direct-audio-sources.md`) and on the YouTube visible-player question (G9).
- Rotate the Discogs consumer secret (exposed briefly 2026-07-17; the leak is fixed).
- Set a dedicated `SESSION_SECRET` (currently falls back to the service-role key).

## Last 3 sessions (newest first; full detail in `docs/HISTORY.md`)

- **2026-12-04**: Claude Code project setup (guard hooks, skills, sub-agents, `CLAUDE.md` split into `.claude/rules/`); three feature research files (DJ features, BPM and key sources, comparable apps); a nine-agent review round, a second review pass and their fixes, on the branch, not merged. 251 tests pass; no audible playback or deployed function tested.
- **2026-11-30 (second session)**: Research round (images, loading, SoundCloud, direct audio, YouTube rules), research ledger created; no app code changed.
- **2026-11-30**: PR #23 merged (`71a555a`). Direct audio answered: it does not work in production. `bd55352` (Discogs load fixes) and `9719e15` (desktop workspace, Decks v1, source switch) on the restarted branch.

## Pointers

- `FUTURE.md` — backlog, pending decisions, Decks mode, roadmap, ideas.
- `docs/HISTORY.md` — complete engineering log and superseded suggestion lists.
- `PRD.md` product requirements · `CLAUDE.md` architecture guide · `docs/CODEBASE-FUNCTIONS.md` function reference · `LOOPY.md` loop playbook.
