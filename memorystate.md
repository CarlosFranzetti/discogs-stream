# MEMORY STATE — Discogs Stream

> Current state only. Where things go:
> - **State** (what is true now, what is deployed, what needs a human) goes in this file. Edit it in place; keep it under about 90 lines.
> - Schedule in `.planning/ROADMAP.md`, feature backlog in `FUTURE.md`.
> - **Finished-session detail** goes in `docs/HISTORY.md`. Add a dated entry there at the end of a session, never edit or delete old ones, then replace the oldest of the three summaries below.

## Recovery checkpoint, 2026-12-23

- PR #34 at 732bb5c passed 265 tests plus Chrome file replacement checks. The next change protects a local file during library lookup. See the release PR for deployment evidence. Live provider rates, Safari and physical audio remain unverified.

- PR #33 at ef8c728 passed 263 tests and Chrome interruption checks. The next change stages local replacements and preserves a paused track on decode failure. See the release PR for final results. Live provider and Mac hardware checks remain open.

- PR #32 delivered split monitoring and EQ at 45bf1e9, verified on the production alias. R2 follow-up covers interrupted cue previews, Play during cue and a short desktop workspace. Check the PR for CI and release IDs. Mac output and device checks remain open.

- PR #31 shipped local decks at 656b765. Mixer follow-up adds per-file EQ and optional L master / R headphone cue. Check the latest release PR and live Vercel revision before resuming. Physical split output and audible checks remain open.

- Desktop priority after PR #30 (90ab46a, 258 tests). Local files use per-deck audio elements, independent ±8% pitch, cue, seek nudging and the existing mixer. Check the deck PR for release evidence. Physical audio checks remain open. No file upload or library sync for local audio.

- Last verified release at R2 start: main 91f9552 (PR #28), Vercel production dpl_7L6V345jjS5faDnP42qVXV8dPJAR. Preview and production each passed four HTTP route checks. Main CI 51188798696 passed 253 tests, type checking and build. Lint had 12 warnings. The production audit reported 6 moderate, 7 high and 1 critical. Track these separately.
- R2 starts with M2 and M8. Test pull-to-refresh containment and restored themes on iOS, then check playlist ordering, keyboard and remaining touch targets. Use the latest PR and live deployment metadata to resume. Notes below predate this checkpoint.
- **Review round (now live)**: nine agents (3 research, 6 review) found problems in the player, track lookup, cloud saving, background verifier, decks and desktop, library data, and edge functions / workflows; all are fixed and merged (detail in `docs/HISTORY.md` 2026-12-04). A second pass (three reviewers over the fix commits) found no path where a playing video is replaced, stopped or skipped; it found edge cases in cloud load, the saver, `usePlayer`, `YouTubePlayer`, the verifier, playlists, decks, the CSV parser and the sign-in callback, all fixed (`3dbb75c`, `3bf50cc`). Checked by tests and headless Chromium only.
- **Not applied**: the migration `supabase/migrations/20261204000000_rescan_log_service_role_only.sql`. The owner must apply it. The detailed security report is kept outside the repository.
- **New function secret**: `DISCOGS_CALLBACK_ORIGINS` (extra allowed sign-in callback origins). The callback must be one of the app's exact origins and there is no pattern for preview deployments, so a preview needs its exact origin listed here to complete Discogs sign-in. Not set anywhere yet.
- **Prod edge functions** (deployed by CI on 2026-12-04 at 20:56 UTC, after the first deploy run on the PR #24 merge failed to fetch the Supabase CLI): `discogs-api` v17, `discogs-auth` v15, `discogs-public` v19, `track-cache` v17, `youtube-search` v18, `youtube-rescan-weekly` v15, `invidious-audio` v12 and `yt-dlp-audio` v12 (`verify_jwt` true on those two, false on the rest); `track-media` v12 unchanged. Live checks on 2026-12-05: `discogs-auth` refuses a foreign callback with 400 `invalid_callback_url`; `discogs-api` answers 401 without a session. Since the deploy the logs show only 200s plus the expected `yt-dlp-audio` 501 and `invidious-audio` 502.
- **Direct audio does not work in production**: every `invidious-audio` call returned 502 on 2026-11-30 (every Invidious and Piped instance failed); `yt-dlp-audio` returns 501 by design. The `<audio>` engine never engages, the pitch fader stays inactive, the client stops probing after three failures. Decks are a volume mixer on YouTube iframes with pitch locked.
- **Health**: `npm test` 251 tests in 20 files pass; `tsc` clean (`npm run typecheck`); `npm run lint` 0 errors, 12 warnings; `npm run build` passes, main chunk 427 kB / 135 kB gzip (was 399 / 126 before this review work). `npm audit fix` could not be run (npm stops with an internal error in this checkout); the lockfile is untouched and 14 advisories (1 critical, 7 high, 6 moderate, all build tooling) remain.
- **Verified in headless Chromium** (phone 390x844, desktop 1440x900, backend blocked): queue panel, source switch, playlist editor with missing tracks, "Remove missing" and Undo, the cloud-save warning, decks surviving Crate to Decks, hiding the workspace and a resize to 900px (same iframe element, same loaded track, "Decks live" button), automatic skipping stopping after three unreachable searches with its message and no track marked non-working. With the live backend (demo crate) the first track resolved an id.
- **NOT verified**: audible playback and real YouTube error handling (embeds answer "Video unavailable" in the sandbox); anything on a real iPhone; Discogs sign-in against the changed function; the sync path against a real account; Firefox keeping a hidden iframe playing; the deployed function changes beyond the two live checks above.
- **Supabase side**: hardening deployed and live-verified 2026-07-17. Weekly rescan runs by pg_cron `0 4 * * 0`.

## Deployment facts that bite

- **verify_jwt**: `invidious-audio` and `yt-dlp-audio` must stay `verify_jwt = true` (`config.toml` matches). Other functions are `false`. A bare `supabase functions deploy` would flip them, so deploy BY NAME (the `guard-bash.mjs` hook blocks the bare form).
- **Edge functions deploy through CI**: `.github/workflows/deploy-edge-functions.yml`. A push to main touching `supabase/functions/**` deploys only the changed function directories; a manual run takes space-separated names. A `_shared` change only emits a warning. Needs the repo secret `SUPABASE_ACCESS_TOKEN`. MCP deploys from remote sessions fail with "requires approval". Workflows now have read-only permissions.
- Confirm the Vercel production target explicitly after a merge. Never infer it from the GitHub branch name.
- **Sign-in callback**: exact-origin match, no patterns; extra origins only through `DISCOGS_CALLBACK_ORIGINS`. The deploy workflow skips files directly under `supabase/functions/`.
- **Migrations are not applied by CI**: apply by hand (see "Not applied").
- **No playback in the cloud dev sandbox**: YouTube embeds answer "Video unavailable" there; playback is verified only on a real device.
- **Preview URLs need a Vercel login**. The local `vercel` CLI token was recorded as expired.
- **Typecheck**: `npm run typecheck`. Bare `tsc --noEmit` checks nothing (root tsconfig has `files: []`).
- **Claude Code setup**: `.claude/settings.json` guard hooks (`guard-bash.mjs`: function deploy with no name, CLI production deploys; `guard-files.mjs`: lockfiles and `.env*` except `.env.example`; self-test `node .claude/hooks/test-guards.mjs`), skills `browser-check`, `prod-check`, `wrap-up`, sub-agents `researcher`, `docs-keeper`, `mobile-ux-auditor`, `code-reviewer`, `security-reviewer`. `CLAUDE.md` holds the always-apply rules; area guidance is in `.claude/rules/*.md`. A cloud environment named `discogs-stream` exists (limited network, setup script `npm ci`), so sessions on it start with dependencies installed.

## Open items needing a human

- Check sign-in and function logs after a verified release. PRs #24 through #27 already merged.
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
