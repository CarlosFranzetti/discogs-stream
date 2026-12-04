---
paths:
  - "src/components/MobilePlayer.tsx"
  - "src/hooks/{useDiscogsAuth,useDiscogsData,useDiscogsSync,useCSVCollection,useCsvTrackExpander,useCoverArtScraper,useTrackCache,useMarketplace,useWantlistPrices,useTrackPreferences}.ts"
  - "src/hooks/useTrackCache.test.ts"
  - "src/services/**"
  - "src/lib/{discogsPublic,csvParser,discogs}.ts"
  - "src/lib/{discogsPublic,csvParser}.test.ts"
  - "src/data/**"
---

# Loading a library from Discogs

Loaded when working on CSV import, account sync, track expansion, cover art, the cloud cache or the demo crate. Two rules: every `discogs-public` call goes through `src/lib/discogsPublic.ts`, and a failed cloud save must be reported, never swallowed.

**Track Identity**: Track IDs combine source, release ID, and position: `${source}-${releaseId}-${position}`. This allows the same release to appear in both collection and wantlist with distinct IDs.

**Discogs Request Queue** (`src/lib/discogsPublic.ts`):
- ALL `discogs-public` calls go through this module-level prioritised queue. Never call the edge function directly (`useMarketplace`, `useCsvTrackExpander`, `useCoverArtScraper` and `useWantlistPrices` already use it)
- One request in flight; priority `high` (release expansion) before `normal` (cover art) before `low` (prices); identical requests are de-duplicated; 1.1 s gap after a real Discogs request, none after a server-cache hit (`x-cache: hit`)
- A 429 pauses the whole queue for `Retry-After`; 502/503/504 and network errors back off 5 s, 10 s, 20 s; three attempts per request; stale low-priority requests are dropped after 60 s while paused
- `useCsvTrackExpander.expandAllDetailed` returns `failedReleaseIds`; `MobilePlayer` retries failed expansions up to three times per session, 45 s apart

**CSV Import System** (`useCSVCollection`, `csvParser`):
- Primary path for loading a collection — no Discogs OAuth required
- Parses Discogs CSV format and converts to Track objects
- On import: immediately writes all tracks to `discogs_track_cache` table via `upsertTracks`, which de-duplicates by track id, checks every chunk, retries once, and THROWS at the end if rows were lost (callers must handle the failure; it is no longer silent)
- On return visit: loads cached tracks (with resolved YouTube IDs and cover art) from DB before background verifier starts
- Persists to localStorage for offline-first fallback
- `triggerImmediate()` from `useBackgroundVerifier` is called after import to start resolving the first track without waiting for the polling interval

**Discogs Diff-Sync** (`useDiscogsSync`, `src/services/discogsSync.ts`):
- Remote Discogs is the source of truth for OAuth-connected users
- Releases removed on Discogs are SOFT-deleted (rows flipped to `working_status='non_working'`) — cached rows are never hard-deleted by sync
- Likes/dislikes (`user_track_preferences`) are read-only from sync's perspective
- A failed `upsertTracks` chunk does not stop sync: it continues and reports `failedRows`; `useDiscogsSync` shows "N rows not saved to the cloud — tap Re-sync to retry"
- Pages upsert incrementally, so a mid-sync drop leaves valid state
- Auto-sync fires only once the local cache is known to be empty; returning users load from cache instantly and re-sync on demand ("Re-sync now")

**Track Expansion** (`useDiscogsData`):
- Converts Discogs releases (collection/wantlist items) into individual tracks
- Fetches full release details including tracklist to create per-track entries
- Batches API calls with controlled concurrency (3 concurrent requests) to avoid rate limits

**Cover Art Scraping** (`useCoverArtScraper`):
- Two-phase loading: instant (database cache) + background (Discogs API scraping)
- Batch loads cached covers from `release_cover_art` table on mount
- Rate-limited background scraping (1 request/second) for missing covers
- Stores scraped covers in database to avoid re-fetching
- Uses `discogs-public` edge function to fetch release data without authentication

**Demo Crate** (`src/data/demoCrate.ts`):
- 25 electro/techno records; offered on the title screen only while the library is empty
- Ids start with `demo-` (`isDemoTrack`). Demo tracks are never written to `discogs_track_cache` or localStorage, and any real import or cloud load replaces them rather than merging
- No hardcoded YouTube ids (the search chain resolves them); covers are generated SVG data URIs
- `?demo` query param loads the crate directly (used by the `/links` page)

**LocalStorage Persistence**: CSV collections, wantlist, and track preferences (likes/dislikes) are stored in localStorage as offline-first fallback. Cloud persistence via `discogs_track_cache` is the primary layer for resolved metadata.
