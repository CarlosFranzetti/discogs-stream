---
paths:
  - "src/components/MobilePlayer.tsx"
  - "src/hooks/{useDiscogsAuth,useDiscogsData,useDiscogsSync,useCSVCollection,useCsvTrackExpander,useCoverArtScraper,useTrackCache,useMarketplace,useWantlistPrices,useTrackPreferences}.ts"
  - "src/hooks/{useTrackCache,useCSVCollection,useCsvTrackExpander}.test.ts"
  - "src/services/**"
  - "src/lib/{discogsPublic,csvParser,csvExport,discogs}.ts"
  - "src/lib/{discogsPublic,csvParser,csvExport}.test.ts"
  - "src/data/**"
---

# Loading a library from Discogs

Loaded when working on CSV import, account sync, track expansion, cover art, the cloud cache or the demo crate. Two rules: every `discogs-public` call goes through `src/lib/discogsPublic.ts`, and a failed cloud save must be reported, never swallowed.

**Track Identity**: Track IDs combine source, release ID, and position: `${source}-${releaseId}-${position}`. This allows the same release to appear in both collection and wantlist with distinct IDs.

**Discogs Request Queue** (`src/lib/discogsPublic.ts`):
- ALL `discogs-public` calls go through this module-level prioritised queue. Never call the edge function directly (`useMarketplace`, `useCsvTrackExpander`, `useCoverArtScraper` and `useWantlistPrices` already use it)
- One request in flight; priority `high` (release expansion) before `normal` (cover art) before `low` (prices); identical requests are de-duplicated; 1.1 s gap after a real Discogs request, none after a server-cache hit (`x-cache: hit`)
- A 429 pauses the whole queue for `Retry-After`; 502/503/504 and network errors pause only that request: 5 s growing with its attempt count, never above 60 s (`BACKOFF_MAX_MS`); three attempts per request, then it is rejected and leaves only a short (5 s) shared pause; each request has a 20 s timeout; stale low-priority requests are dropped after 60 s while paused
- `useCsvTrackExpander.expandAllDetailed` returns `failedReleaseIds`; `MobilePlayer` retries failed expansions up to three times per session, 45 s apart

**CSV Import System** (`useCSVCollection`, `csvParser`):
- Primary path for loading a collection — no Discogs OAuth required
- Parses Discogs CSV format and converts to Track objects. The parser is quote-aware: a quote opens a quoted field only at the START of a field, so a title containing 12" does not swallow later rows (newlines, commas and doubled quotes inside fields, CRLF, BOM) and de-duplicates a release listed twice (`parseDiscogsCSVDetailed` reports the duplicate count; not yet shown on import, `FUTURE.md` I12); ids of normal rows are unchanged
- `useCSVCollection` uses guarded storage; an unreadable blob is left in place, not overwritten
- The CSV merge does not re-add placeholders of expanded releases and does not replace an in-memory track with the stored CSV copy. On load, a release-level placeholder whose individual tracks are already in the cloud is replaced from the cloud with no Discogs lookup, and auto-expansion waits for the cloud load
- On import there is no explicit upsert: the same changed-rows saver in `MobilePlayer` stores the tracks (see Cloud saving). `upsertTracks` de-duplicates by track id, checks every chunk, retries once, and THROWS at the end if rows were lost (callers must handle the failure; it is not silent)
- On return visit: loads cached tracks (with resolved YouTube IDs and cover art) from DB before background verifier starts
- `triggerImmediate()` from `useBackgroundVerifier` is called after import to start resolving the first track without waiting for the polling interval

**Discogs Diff-Sync** (`useDiscogsSync`, `src/services/discogsSync.ts`):
- Remote Discogs is the source of truth for OAuth-connected users
- Releases removed on Discogs are SOFT-deleted (rows flipped to `working_status='non_working'`) — cached rows are never hard-deleted by sync. Reconcile is per list: a release gone from both lists is soft-deleted everywhere (`soft_delete_releases`); a release that stays in the other list loses only that list's rows (`soft_delete_source_releases`, ignored safely if the deployed `discogs-api` does not know it yet). A dedicated `removed_at` so the verifier and rescan cannot revive such a row is not built (`FUTURE.md` I6)
- After a sync, rows the library does not have are added without a reload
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
- Stores scraped covers in database to avoid re-fetching. Cover updates patch cover fields only (a stale snapshot used to be able to erase a link found meanwhile)
- Uses `discogs-public` edge function to fetch release data without authentication

**Demo Crate** (`src/data/demoCrate.ts`):
- 25 electro/techno records; offered on the title screen only while the library is empty
- Ids start with `demo-` (`isDemoTrack`). Demo tracks are never written to `discogs_track_cache` or localStorage, and any real import or cloud load replaces them rather than merging
- No hardcoded YouTube ids (the search chain resolves them); covers are generated SVG data URIs
- `?demo` query param loads the crate directly (used by the `/links` page)

**Cloud load** (`useTrackCache.loadTracksResult` returns `{ rows, ok }`): a cloud library that cannot be READ is never treated as empty (that would upload the local library over it and look every release up again). `MobilePlayer` retries after 5 s, 15 s, 45 s, then every 2 min; `cacheStatus` stays `loading` until a load succeeds. After the third failure it carries on from the device WITHOUT saving (`cloudGaveUp`), lets expansion run and shows "Can't reach the cloud library. Working from this device; changes are not being saved for now."

**Cloud saving** (`MobilePlayer` + `useTrackCache`): there is no whole-library write-back. Rows loaded from the cloud are recorded with the signature of the track they turn into (`trackCacheSignature(rowToTrack(row))`), so a return visit uploads nothing unchanged. A row that changed while being sent is sent again; a save in flight during "Clear data" is followed by a second delete; a past failure cannot block later saves; the bookkeeping maps are pruned. A release with only some of its tracks in the cloud is restored as-is (`FUTURE.md` I15). Only rows whose saved fields differ from what the cloud is known to hold are sent (`trackCacheSignature` / `rowCacheSignature`; one shared `trackToCacheFields` mapping). Saving waits for the initial cloud load. A failure is shown once ("Some changes are not saved to the cloud yet. Retrying in the background.") and retried with backoff (30 s doubling to 5 min). On an owner change (sign in / out) the tracks on screen are not copied under the new owner. "Clear data" also clears the local account cache, cancels pending saves and reports a failed cloud delete (`deleteTracks` throws on failure). Demo tracks never write preferences to the cloud.

**LocalStorage Persistence**: CSV collections, wantlist, and track preferences (likes/dislikes) are stored in localStorage as offline-first fallback. The connected account's cache is written after 5 s of quiet and on page hide, stores the library once, and is skipped above 4,500 tracks (`MAX_LOCALLY_CACHED_TRACKS` in `src/data/discogsCache.ts`). Cloud persistence via `discogs_track_cache` is the primary layer for resolved metadata. Genre at ingest is the release's first genre, else its first style (styles are not a separate field; `FUTURE.md` I9). Wantlist price lookups that fail can be retried after 60 s (`useWantlistPrices`). CSV export (`src/lib/csvExport.ts`) escapes quotes and leading formula characters.
