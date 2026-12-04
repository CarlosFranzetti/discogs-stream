---
paths:
  - "supabase/**"
  - ".github/workflows/**"
---

# Edge functions and database

Loaded when working under `supabase/` or on the deploy workflow. Functions deploy ONLY by name through `.github/workflows/deploy-edge-functions.yml` on a merge to master; a bare `supabase functions deploy` is blocked by a hook because it would reset `verify_jwt` on the two audio functions. The repository is public: never commit a secret, and keep security findings out of the repo until fixed.

## Edge functions

Located in `supabase/functions/`:
- `discogs-auth`: OAuth1 token exchange. The sign-in callback URL must be one of the app's exact origins; extra origins (a preview deployment, another local port) come only from the `DISCOGS_CALLBACK_ORIGINS` function secret, there is no pattern for preview deployments, so a preview needs its exact origin listed there. The canonical form of the callback is what is sent on. The exchange sends its values in the request body; the client's query-string fallback stays until the new function is deployed (`FUTURE.md` E11)
- `discogs-api`: Proxies Discogs API calls (collection, wantlist, release details) and the soft-delete actions `soft_delete_releases` (all lists, unless a `source` is given) and `soft_delete_source_releases` (needs a `source`; the client ignores an older deployed function that lacks it)
- `discogs-public`: Fetches release data and marketplace stats from Discogs for CSV imports, cover art and prices. Every request authenticates with the `Authorization: Discogs key=…, secret=…` header (no credentials in URLs). Upstream 429 → 429 with `Retry-After`; other upstream errors → 502 (logged with status); success carries `x-cache: hit|miss` and, on a miss, `x-discogs-ratelimit-remaining` (CORS-exposed). Clients must call it through `src/lib/discogsPublic.ts`
- `youtube-search`: clips over-long text instead of refusing it and bounds the page token and result count. YouTube search with failsafe chain (yt-dlp → YouTube scrape → Invidious → Piped → YouTube API). yt-dlp is an instant no-op in Supabase's edge runtime (no subprocesses) but kept first for self-hosted deployments; the results-page scrape is the reliable quota-free tier
- `track-media`: CRUD for saved track-to-media mappings (stores YouTube IDs or Bandcamp embeds per release/track)
- `invidious-audio`: Extracts direct audio stream URLs; races the vetted Invidious instances, then Piped (`/streams/{id}`), within about 8s and prefers m4a (quota-free). `verify_jwt = true`
- `yt-dlp-audio`: Extracts audio URLs using yt-dlp; returns 501 `yt_dlp_unavailable` immediately on Supabase (no subprocesses), works only if self-hosted. `verify_jwt = true`
- `track-cache`: CRUD for `discogs_track_cache` table (persists track metadata across sessions). Writes/deletes on username-keyed rows require a valid HMAC session; `csv-*` capability keys pass as-is. `get` pages internally in 1000-row batches with no total cap (PostgREST's 1000-row response cap used to truncate collections >1000 tracks); upsert de-duplicates by `track_id` (last wins) and every `db_error` logs the Postgres code and message and returns the code; client upserts are chunked at 500 rows/request
- `youtube-rescan-weekly`: Weekly link-health rescan — walks `discogs_track_cache`, re-runs the `youtube-search` chain, updates youtube1/youtube2 and flips `working_status`; logs to `rescan_log`. Scheduled via pg_cron `0 4 * * 0` (after daily YouTube quota reset); paced at ~100 rows/min (600ms between calls). Manual trigger: POST `{ "limit": N }`
- `_shared/session.ts`: Shared session helpers used across functions

**Conventions (branch 2026-12-04, not yet deployed)**: validate inputs before use. Upstream failures return short stable codes instead of raw messages: `upstream_error`, `server_error`, `persist_failed`, `invalid_params`, `invalid_callback_url`, `invalid_input` (plus `invalid_source` in `discogs-api`). Workflows in `.github/workflows/` have read-only permissions; the deploy workflow skips files directly under `supabase/functions/`. Keep security findings out of this repository; the detailed report is kept outside it. Open hardening is listed generally in `FUTURE.md` E11.

## Database tables

- `release_cover_art` - Caches Discogs cover art URLs to avoid re-scraping
- `discogs_track_cache` - Persists full track metadata (artist, title, album, genre, label, year, cover URLs, YouTube IDs, working_status) keyed by `owner_key + track_id`
- `track_media_links` - Saved track-to-media mappings (YouTube IDs / Bandcamp embeds per release/track position)
- `search_cache` / `youtube_videos` - YouTube search result caching
- `user_tokens` - Discogs OAuth tokens (server-side, used by sync/rescan)
- `rescan_log` - Audit log of weekly rescan passes. Migration `20261204000000_rescan_log_service_role_only.sql` (restricts it to the service role) is written but NOT applied; migrations are not applied by CI

Edge functions need these environment variables (set in Supabase, never in the repo):
- `DISCOGS_CONSUMER_KEY`, `DISCOGS_CONSUMER_SECRET` - OAuth credentials
- `YOUTUBE_API_KEY` - For YouTube search fallback (yt-dlp/Invidious run regardless)
- `DISCOGS_CALLBACK_ORIGINS` - Optional, extra allowed sign-in callback origins (comma-separated list read by `discogs-auth`; exact origins only)
