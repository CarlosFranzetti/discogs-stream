# Engineering history — Discogs Stream

Append-only record of finished engineering sessions. Entries are never deleted or rewritten; new ones go at the top of the Log, newest first. Live state is in `../memorystate.md`, forward-looking plans are in `../FUTURE.md`.

Layout: Log (dated entries) · Superseded: Current State snapshot of 2026-11-11 · Superseded: Suggestions v2 · Superseded: Suggestions v1 · Completed deploy-time checklist.

Items from the old Suggestions sections that are demonstrably done (so they are not carried into FUTURE.md): direct audio + Media Session (A1/A2, `4eed9e2`), crate-digging filters (B2), wantlist price badges (B1), candidate failover (A3), set-length totals (A4), virtualized playlist sheet (D2, `0e24a87`), code-splitting (D1), CI gate (D4, `.github/workflows/ci.yml`), the 1000-row cap, the dead Invidious list, and the unconsumed direct-audio functions.

## Log

<!-- Add new entries directly below this line, newest first. -->

### 2026-12-04: Claude Code setup, feature research, nine-agent review round and fixes (branch, not merged)
- **State**: all on `claude/check-out-jkrunj`, NOT merged, nothing live. Commits: `cc069d5`, `21aaa39` (setup), `1624f7d`, `40e5a3a`, `9ce7751`, `96b0e31`, `206e222` (review fixes), plus research commits.
- **Claude Code setup**: `.claude/settings.json` guard hooks (`guard-bash.mjs` blocks a function deploy with no function name and CLI production deploys; `guard-files.mjs` blocks hand edits to lockfiles and `.env*` except `.env.example`; self-test `node .claude/hooks/test-guards.mjs`); skills `browser-check` (dev server + headless Chromium harness), `prod-check`, `wrap-up`; sub-agents `researcher`, `docs-keeper`, `mobile-ux-auditor`, `code-reviewer`, `security-reviewer`. `CLAUDE.md` was split: always-apply rules stay, area guidance moved to path-scoped `.claude/rules/*.md`. A cloud environment named `discogs-stream` exists (limited network, setup script `npm ci`).
- **Feature research** (`docs/research/2026-12-04/`: `dj-feature-map.md`, `bpm-key-sources.md`, `comparable-apps.md`; rows added to `docs/research/INDEX.md`). Candidates recorded in `FUTURE.md` Phase J (not commitments). Not possible on YouTube iframes: sync, key lock, EQ, waveform, headphone cue.
- **Review round**: nine parallel agents (3 research, 6 review) found problems in five areas plus data and edge functions; fixed on the branch:
  - Player: `YouTubePlayer` calls the latest callbacks (they were frozen at mount, so errors and "track ended" ran against the first track), loads a video id that arrives before the iframe is ready, uses the shared `loadYouTubeApi()` with retry. `usePlayer` keeps the PLAYING track in the queue when the library replaces or hides its id until playback moves on (a dislike still removes it); a seek keeps the transport state; forward steps clamp only to the length the player reports; held scan steps add up (600 ms settle window); `skipNext` / `skipPrev` / `selectTrack` have stable identities; `sortSequential` uses shared collators (same order, tested against the old comparator).
  - Finding a track's video: the resolve effect is keyed on the track id plus a manual retry counter, so a lookup in flight is not cancelled when the track object is patched. `searchForVideoDetailed` returns `found | none | error`; only `none` marks `non_working`. Automatic skipping is bounded: 3 in a row when the search cannot be reached, 12 when tracks have no video, then playback pauses with a message and pressing play retries; a track that plays resets the counts. Prefetch no longer marks `non_working`. `handlePlayerError`: error 5 reloads the same video once and never marks the track dead; after the awaited re-search nothing is done to a different track now playing. Moving to a track with no id calls `stopVideo()`.
  - Cloud saving: the whole-library write-back is gone (roadmap D8). Only rows whose saved fields differ from what the cloud is known to hold are sent (`trackCacheSignature` / `rowCacheSignature`, one shared `trackToCacheFields`); saving waits for the initial cloud load; failures are shown once and retried with backoff (30 s doubling to 5 min). On an owner change the tracks on screen are not copied under the new owner. CSV import no longer does its own upsert. A release-level placeholder whose tracks are already in the cloud is replaced from the cloud with no Discogs lookup; auto-expansion waits for the cloud load. After a sync, new rows are added without a reload. The CSV merge no longer re-adds placeholders of expanded releases nor replaces an in-memory track with the stored copy. Cover-art updates patch cover fields only. "Clear data" also clears the local account cache, cancels pending saves and reports a failed cloud delete (`deleteTracks` throws). The account's localStorage cache is written after 5 s of quiet and on page hide, stores the library once, and is skipped above 4,500 tracks (`MAX_LOCALLY_CACHED_TRACKS`).
  - Background verifier: reports patches (`patchTrack`), never writes `non_working` or an empty id over a linked track, skips the current track when it already has an id, at most 3 attempts per track per session with 1 / 5 / 20 minute backoff, forced refresh only on a retry after a `none`, leaves status alone on `error`, timers live for the whole mount.
  - Decks and desktop: decks stay mounted once opened (Crate to Decks, the header menu button and a window under 1024px only hide them; `DesktopWorkspace` props `hidden`, `onDecksEngagedChange`; "Decks live" button). Loading, dropping onto or ejecting a PLAYING deck is refused with a message. `loadYouTubeApi` rejects on script error or after 10 s and can be retried; a deck whose player cannot start shows an error with Retry. Hotkeys match physical keys (`e.code`), work while a fader has focus, do not repeat. CUE is CDJ style (paused sets the cue, playing returns to the cue and pauses, hold previews). Deck length comes from the player. Pure logic in `src/components/decks/deckLogic.ts`. `useIsDesktop` is the exact 1024px breakpoint (same as Tailwind `lg:`).
  - Library data: `discogsPublic` retry pause is per request, capped at 60 s, with a 20 s request timeout (was a fixed 5 s, 10 s, 20 s). CSV parser is quote-aware (newlines, commas, doubled quotes, CRLF, BOM) and de-duplicates a release listed twice; ids of normal rows are unchanged. `useCSVCollection` uses guarded storage and leaves an unreadable blob in place. User playlists: an unparseable blob is backed up under `discogs_stream_user_playlists_v1_corrupt_<timestamp>` and never overwritten; two tabs converge through the `storage` event; `storageError` shows a notice; the editor says how many tracks are not in the library and offers "Remove missing"; Undo reverses one edit. Sync reconcile is per list (`soft_delete_releases` when a release is gone from both lists, `soft_delete_source_releases` when it stays in the other list; ignored safely if the deployed function does not know it). Facet matching ignores case and surrounding space (a Discogs " (2)" suffix is kept, so "Fire (2)" and "Fire (3)" stay different labels, per the working-tree code at the time of writing). Demo tracks never write preferences to the cloud. Failed wantlist price lookups can be retried after 60 s.
  - Edge functions and workflows (general terms; the detailed security report stays outside the repository): inputs are validated before use, upstream failures return short stable codes (`upstream_error`, `server_error`, `persist_failed`, `invalid_params`, `invalid_callback_url`, `invalid_input`), the sign-in exchange sends its values in the request body, the sign-in callback must be one of the app's exact origins (extra origins through the `DISCOGS_CALLBACK_ORIGINS` function secret; preview deployments cannot complete Discogs sign-in without it), workflows have read-only permissions, CSV export escapes quotes and leading formula characters (`src/lib/csvExport.ts`). New migration `supabase/migrations/20261204000000_rescan_log_service_role_only.sql` is NOT applied.
  - Performance: `useAuth` callbacks are stable (the unstable `signOut` defeated the memo on `PlaylistPanel`: measured 212 panel renders per 10 s of playback with two views, 12 with a stable one); one keydown listener registered once; memoised cover, track info and transport; no-op patches return the same array.
- **Verified**: `npm test` 238 tests in 20 files pass; typecheck clean; lint 0 errors, 13 warnings (was 14); build passes, main chunk 423 kB / 134 kB gzip (was 399 / 126). Edge functions type-check with Deno except one error on a line not touched (`youtube-search` yt-dlp tier, `child.stderrOutput`); they were NOT deployed or run. Headless Chromium (phone 390x844, desktop 1440x900, backend blocked): queue panel, source switch, playlist editor with missing tracks, "Remove missing" and Undo, the cloud-save warning, decks surviving Crate to Decks, hiding the workspace and a resize to 900px (same iframe element, same loaded track, "Decks live" button), automatic skipping stopping after three unreachable searches without marking any track non-working. With the live backend (demo crate) the first track resolved an id.
- **NOT verified**: audible playback and real YouTube error handling (embeds answer "Video unavailable" in the sandbox); anything on a real iPhone; Discogs sign-in against the changed function; the sync path against a real account; Firefox keeping a hidden iframe playing.
- **Second review pass** (three reviewers over the fix commits; fixes `3dbb75c`, `3bf50cc`): no path was found where a playing video is replaced, stopped or skipped. Edge cases found and fixed:
  - Cloud load: a cloud library that cannot be READ is no longer treated as empty (which would have uploaded the local library over it and looked every release up again). `useTrackCache.loadTracksResult` returns `{ rows, ok }`; `MobilePlayer` retries after 5 s, 15 s, 45 s, then every 2 min; after the third failure it carries on from the device without saving, lets expansion run and shows "Can't reach the cloud library. Working from this device; changes are not being saved for now." (`cloudGaveUp`). `cacheStatus` stays `loading` until a load succeeds.
  - Saver: rows loaded from the cloud are recorded with the signature of the track they turn into, so a return visit uploads nothing unchanged (headless Chromium with a fake cloud: 5 cloud rows, 1 changed row saved, two already-expanded releases restored with no Discogs lookup). A row that changed while being sent is sent again; a save in flight during "Clear data" is followed by a second delete; a past failure cannot block later saves; the bookkeeping maps are pruned.
  - `usePlayer`: a pause right after a seek stays paused; a track paused part-way through is kept like a playing one when the library replaces it; the seek-settle window and a timeline drag do not carry over to the next track; the time tick ignores a position the iframe cannot report yet (this caused NaN in the timeline SVG).
  - `YouTubePlayer`: an empty video id STOPS the loaded video (the wrapper owns this; `MobilePlayer` no longer calls `stopVideo` itself) and the same id asked for again is loaded afresh. `handlePlayerError` is ignored when the track has no video or the error belongs to another video; the one reload after error 5 is allowed again once the track has played. Lock-screen and media-key Play retries a stalled track like the on-screen button. The automatic-skip stop is repeated after 200 ms so the transport shows paused.
  - Verifier: a search that could not be reached waits longer each time (1 / 5 / 20 min) but does not use up a track's three tries; only "nothing found" answers count.
  - Playlists: a stored blob that becomes unreadable mid-session (or arrives through the `storage` event) is copied aside and never read as "every playlist was deleted elsewhere"; an unreadable blob is backed up once per distinct content; Undo of "Remove missing" keeps a reorder made since; "Remove missing" is replaced by "The library is still loading." while the library is loading, expanding or syncing (`libraryLoading` prop, `MobilePlayer` to `PlaylistPanel` to `PlaylistEditor`). The facet picker un-ticks a value stored in another spelling (toggle by folded key).
  - Decks: Play during a CUE hold latches; a deck counts as live from the Play press (4 s allowance if the player never answers), so a load cannot land between the press and the sound; CUE does nothing while a deck is loading and does not store the end of a finished track. The "return to start" dialog says the decks will stop when they are loaded (that path still unmounts them, open as G15).
  - CSV: a quote opens a quoted field only at the START of a field, so a title containing 12" no longer swallows the rows after it.
  - Edge functions (general terms): sign-in origins are matched exactly and the canonical form is what is sent on; there is no pattern for preview deployments, so a preview needs its exact origin in `DISCOGS_CALLBACK_ORIGINS`. `youtube-search` clips over-long text instead of refusing it and bounds the page token and result count. The deploy workflow skips files directly under `supabase/functions/`.
  - Numbers after the second pass: 251 tests in 20 files; lint 0 errors, 12 warnings; build passes, main chunk 427 kB / 135 kB gzip. `npm audit fix` could not be run (npm internal error in this checkout); 14 advisories (1 critical, 7 high, 6 moderate, all build tooling) remain, lockfile untouched. The figures in "Verified" above are from before this pass.
- **Open items**: added to `FUTURE.md` as I1 to I16, G11 to G15, D11 to D15, E11, E12 and Phase J. Undecided: whether "Start Listening" should start playback by itself (I14).

### 2026-11-30 (second session) — Research round: images, loading, SoundCloud, direct audio, YouTube rules
- Carlos asked for parallel research on fast image loading and caching, SoundCloud mixes, and ways round the open issues, with the lookups visible and stored for the future. No app code changed.
- Seven research agents ran in parallel, each writing one file with a log of every lookup: `docs/research/2026-11-30/` (`image-and-load-audit`, `discogs-image-cdn`, `browser-image-caching`, `image-proxy-options`, `soundcloud-mixes`, `direct-audio-sources`, `youtube-player-rules-and-decks`). Synthesis in `00-summary.md`.
- New research ledger: `docs/research/README.md` (format and rules) and `docs/research/INDEX.md` (answers and re-check dates). `CLAUDE.md` now says to read the index before researching.
- Main conclusions: covers are slow because list rows load the 600px image (about 69 KB) when a 150px one (about 3 KB) is available, and because the browser gets no size or priority hints; Discogs' host already sets a one-year cache header, sends no CORS headers and its terms restrict re-hosting, so no proxy and no service-worker image cache. Every library change rewrites the whole library to the cloud (confirmed in the code). SoundCloud mixes are buildable through the official widget and key-less oEmbed, without pitch and with limits on stored data. No public direct-audio source exists; a private home yt-dlp box is the only route and breaches YouTube's terms. YouTube's policy text conflicts with a hidden player, which applies to the whole app.
- Roadmap: added D9, D10, B18, G9, E9 and the research result on A6.
- Limits: no returning-user load was watched in a network panel; the CSV re-expansion claim is read from code only; several third-party facts are marked reported or unverified in their files.

### 2026-11-30 — Merge confirmed, direct audio answered (no), Discogs load fixes (`bd55352`), desktop workspace, Decks v1 and source switch (`9719e15`)
- **State**: Carlos merged PR #23 himself on 2026-11-29/30. `origin/master` is `71a555a` (merge of `claude/check-out-jkrunj`); Vercel production is READY on it (`dpl_65AUQixFVTKKhiaejY3d8LNpyPSb`). Everything up to the playlist-panel second pass is live: virtualized playlist, user playlists, demo crate, `/links`, filter rail and picker, playlist editor, play in order. CI deployed `invidious-audio` v9 and `yt-dlp-audio` v9 (`verify_jwt` true on both); `youtube-search` is v16, `track-cache` v15, `discogs-public` v17 (the last two do not include this session's changes). The branch was restarted from master and carries two commits, pushed, not merged, not deployed: `bd55352` and `9719e15`. Merging ships the frontend and, through CI, `discogs-public` and `track-cache`.
- **Health on the branch**: 96 tests passing across 9 files, typecheck 0 errors, lint 0 errors / 13 warnings, build OK.
- **Direct audio does NOT work in production (roadmap R3 answered)**. Production logs of 2026-11-30 00:03 UTC: every `invidious-audio` call returned 502. All instances failed: yewtu.be 403, inv.nadeko.net 403, invidious.nerdvpn.de 403, invidious.f5.si 530, iv.melmac.space TLS certificate mismatch, pipedapi.adminforge.de 403, api.piped.private.coffee 500, pipedapi.reallyaweso.me 502. `yt-dlp-audio` returns 501 as designed. So the `<audio>` engine never engages, the pitch fader stays inactive, and the client disables the probe after three failures per session. Consequence for Decks: v1 is a volume mixer on YouTube iframes with pitch locked; real pitch, nudge-by-rate and scratch stay blocked until a direct-stream source exists (a self-hosted yt-dlp or Invidious is the only route identified so far).
- **"The Discogs load was running a bit wonky" — evidence** (same minute in production, right after Carlos connected his Discogs account):
  - About 30 `discogs-public` calls in about 30 s (release details plus `/marketplace/stats/<id>` price lookups), then 14 release requests in a row failed with HTTP 500 and the log line `Discogs API error:` with an empty body. Cause: the release path sent only the consumer key in the query string, which Discogs treats as the low unauthenticated rate tier; the 429 was turned into a 500; no caller backed off or retried; price lookups (least important) kept using the budget release lookups needed. A release whose lookup failed stayed an album-titled placeholder for the rest of the session (12 wantlist releases were still unexpanded in the cache).
  - Two `track-cache` upserts returned 500 `db_error` with nothing logged. The client never checked the result of `supabase.functions.invoke`, so the rows were lost silently and sync reported success. Most likely cause (not proven): the same `track_id` twice in one batch, for example two copies of one release in the collection, which makes Postgres reject the whole `ON CONFLICT` batch.
- **Discogs load fixes (`bd55352`)**:
  - `supabase/functions/discogs-public`: every request uses the `Authorization: Discogs key=..., secret=...` header (no credentials in URLs any more); one shared fetch helper; upstream 429 becomes 429 with `Retry-After`; other upstream errors become 502 (logged with status); success carries `x-cache: hit|miss` and, on a miss, `x-discogs-ratelimit-remaining`; those headers are CORS-exposed.
  - `supabase/functions/track-cache`: upsert de-duplicates by `track_id` (last wins); every `db_error` logs the Postgres code and message and returns the code.
  - New `src/lib/discogsPublic.ts`: one module-level, prioritised queue for all `discogs-public` calls. One request in flight; `high` (release expansion) before `normal` (cover art) before `low` (prices); identical requests de-duplicated; 1.1 s gap after a real Discogs request, none after a server-cache hit; a 429 pauses the whole queue for `Retry-After`; 502/503/504/network errors back off 5 s, 10 s, 20 s; three attempts per request; stale low-priority requests are dropped after 60 s while paused. Tests: `src/lib/discogsPublic.test.ts` (13). Callers moved onto it: `useMarketplace`, `useCsvTrackExpander`, `useCoverArtScraper`; `useWantlistPrices` no longer paces itself; the price cache is shared across hook instances.
  - `useCsvTrackExpander` adds `expandAllDetailed` (returns `failedReleaseIds`); `MobilePlayer` retries failed expansions up to three times per session, 45 s apart.
  - `useTrackCache.upsertTracks` de-duplicates, checks each chunk, retries once after 1.5 s, logs, and throws at the end if rows were lost (`src/hooks/useTrackCache.test.ts`). `discogsSync` keeps going after a failed chunk and reports `failedRows`; `useDiscogsSync` shows "N rows not saved to the cloud — tap Re-sync to retry".
  - Not verified live: none of this is deployed. After the merge, check the function logs for 429/502 instead of 500 and for `track-cache ... db_error:` lines (they will name the real cause if it recurs).
- **Collection / Wantlist more prominent (`9719e15`)**: the two source chips at the end of the scrolling filter rail are replaced by a full-width three-way switch at the top of the queue: All / Collection / Wantlist, each with its track count (counts come from the library, so a switched-off source still shows its size). Shown only when the library has both sources and no playlist is playing. New panel prop `onSetSources`; falls back to `onToggleSource`.
- **Desktop workspace (`9719e15`)**:
  - At 1024px and wider (`src/hooks/useIsDesktop.ts`) the player sits in a 420px column on the left and `src/components/desktop/DesktopWorkspace.tsx` fills the rest. `src/index.css` lifts the 480px `#root` cap with `#root:has([data-desktop-workspace])`; every other screen keeps the phone-width column. The header menu button (and the `P` key) hides / shows the workspace on desktop and opens the sheet on the phone. The menu button now has an aria-label and a 40px target (part of audit item M3).
  - The playlist panel was extracted to `src/components/playlist/PlaylistPanel.tsx` (memoised; props `variant: 'sheet' | 'docked'`, `initialTab`, `renderTitle`, `quickAddPlaylistId`, `onOpenPlaylistChange`, `rowActions`, `onSetSources`). `src/components/MobilePlaylistSheet.tsx` is now a thin Radix sheet around it. `MobilePlayer` builds one memoised `panelProps` object for the sheet and every docked view.
  - Crate mode: one, two or three views side by side (count remembered in localStorage `discogs_stream_desktop_panes_v1`; default 2, or 3 at 1500px and wider). The first view starts on the Queue, the others on Playlists. Building playlists: drag a row onto a playlist row or onto an open playlist editor (`src/lib/dnd.ts`, MIME `application/x-discogs-track`, payload is the track id), or open a playlist in one view and the + in another view adds straight to it (a line under the view says "+ adds to <name>"; rows already in it show a tick).
  - Decks mode (roadmap G2, G3, G5 started, v1): `src/components/decks/` (`DecksView`, `DeckPanel`, `DeckControls`, `Platter`, `Mixer`, `useDeck`), `src/lib/mixer.ts` (crossfader curves, platter angle, clock; 15 tests) and `src/lib/youtubeApi.ts` (shared API loader). Two decks, each its own hidden YouTube player; load with the A / B buttons on library rows, by clicking a row (first free deck) or by dragging a row onto a deck; cue, play / pause, nudge buttons, eject; the platter turns at 33⅓ rpm with a position marker; click-drag on the platter top scrubs (seeks on release), two-finger scroll on the rim nudges by small seeks; channel faders, master, crossfader with Smooth (constant power) and Cut curves; keys Q / P play, A / L cue. The pitch fader is drawn but locked, with the reason. When a deck hits an unplayable video (embedding disabled, removed) it tries up to two other uploads (cached alternate, then a forced re-search) before showing an error. Entering Decks pauses the single player, hides its column and turns its transport keys off.
  - Tests added: `src/components/playlist/PlaylistPanel.test.tsx` (7).
- **Verified and not verified**: driven in headless Chromium against the live backend: desktop Crate mode (two views, quick add, drag onto an editor); Decks (loading two tracks resolved real YouTube ids, mixer volume reached the deck's video element: 0.57 = master 0.8 × centre crossfade); the source switch on phone (390×844) and desktop with a seeded collection and wantlist (backend calls blocked in that run, so no test rows were written). NOT verified: any audible playback. In this sandbox YouTube answers every embed with "Video unavailable" (the existing single player fails the same way), so deck play, time advance, scrub and nudge seeks, two streams at once, and the fallback to another upload are untested with real audio. Not tried on a real Mac trackpad, in Safari, or on a real iPhone; vertical faders in Safari are a known doubt.
- **Still open**: YouTube's terms on two overlapping embedded players. Known gaps are in `FUTURE.md` (Decks: no pitch, scrub seeks on release only, playlist-editor rows not draggable to a deck or another playlist, single library view in Decks, no BPM, decks state lost when leaving Decks, little room on laptop screens under about 800px; desktop: title screen and Settings still phone-width, keyboard focus order not reviewed). The rest of the audit backlog is unchanged.

### 2026-11-29 — Roadmap consolidated
- Carlos reviewed the playlist-panel second pass from screenshots ("looking amazing") and asked for everything to go on the roadmap, the build pushed, then a pause. No code changed.
- `FUTURE.md`: the Roadmap is now the single list of everything planned or done. Added a release order (R1 merge, R2 real-iPhone check, R3 verify direct audio), B8 to B13 (panel second pass done; playlist sync, bulk select, export/share, BPM/key, marketplace data), D5 to D8 (large-collection work, previously only in the ideas list), E5 to E8 (secret rotation, pending code reviews, stale function reference, panel component tests), Phase F (the mobile audit backlog as F1 to F13, including a typography decision and two panel details noticed in testing), Phase G (Decks as G1 to G7) and Phase H (launch: `/links`, the Instagram kit, posting).
- State at the pause: branch `claude/check-out-jkrunj` is five code commits ahead of master plus this docs commit; nothing merged, nothing deployed to production.

### 2026-11-21 (second session) — Playlist-panel second pass: filter rail and picker, playlist editor, play in order, `usePlayer` fix
- **State**: on `claude/check-out-jkrunj` as `763e32a` plus the commit carrying this entry; not merged, not deployed. Carlos chose Filters option A and Playlist editor option A plus two things from option C (running set length, "Move to position…"). Both are built.
- **Panel title**: Carlos asked for the italic serif heading in the mockup to go. The panel title ("Up Next" / "Playlists" / the playing playlist's name) is now the UI sans, small, bold, upper-case and in the theme's primary colour; the playlist name in the editor is sans bold. The global `h1, h2, h3` serif rule in `src/index.css` is unchanged (the player's track title still uses it).
- **Health**: tests 58 passing across 5 files, typecheck 0 errors, lint 0 errors / 14 warnings, build OK.
- **Filters, "one rail, one picker"**:
  - New pure module `src/lib/facets.ts` (`FacetKey`, `FacetSelections`, `FACET_KEYS`, `FACET_LABELS`, `EMPTY_FACETS`, `facetValue`, `countSelected`, `parseSearchTerms`, `matchesSearch`, `matchesFacets`, `filterTracks`, `facetOptions`, `formatRuntime`). The playlist panel, the facet picker and the add-tracks picker all filter through it. Tests: `src/lib/facets.test.ts` (27).
  - `src/components/playlist/FacetRail.tsx`: one horizontally scrolling, never-wrapping row of 32px chips (Sort, each facet with two or more values in the queue or a selection, then the Collection / Wantlist toggles). A second single row holds applied filters as removable chips, "Clear all" when two or more are applied, and a "Save N as playlist" chip when a search or filter is active.
  - `src/components/playlist/FacetPicker.tsx`: tapping a facet chip replaces the panel body (no second sheet). Draft selection, "‹ Filters" cancels, a search field when the facet has more than 8 values, rows with counts, at most 50 values listed without a search ("N more — type to search"), and a bottom bar with Clear and a primary button stating the result count ("Show 3 tracks"), disabled at zero. Counts are disjunctive: computed over tracks matching the search and every other facet, so a value that would return nothing is not offered. Row order is fixed while the picker is open.
  - Sort is now a chip opening the same picker with six options: Queue order, Artist A–Z, Title A–Z, Genre, Year, Label (Year and Label are new).
  - The old design (a Filter toggle expanding four wrapping chip rows, top 12 values per facet) is gone; there is no cap now because the picker scrolls and searches. "Save these N as…" is no longer a permanent row: the chip reveals a name field when tapped, and after saving a notice offers "Open".
- **Playlist editor**:
  - `src/components/playlist/PlaylistEditor.tsx`, opened by tapping a playlist in the Playlists tab (the play button on the row still plays immediately). Listen mode: tap a row to play from there; each row shows the running set length; the header shows track count and "set length"; bottom bar "Play in order" and "Shuffle". Edit mode (Edit / Done): name becomes a field, red remove control on the left, a row-number chip opening "Move to position…" (number field, Move, move-to-top, move-to-end), drag handle on the right, bottom bar "Add tracks from library" and delete.
  - Reorder is a handle-only pointer drag (`touch-action: none` on the handle only, so the row body still scrolls and nothing competes with the panel edge swipe), fixed row heights in edit mode, auto-scroll near the list edges, and arrow keys on the handle as the non-drag alternative. No new dependency.
  - `src/components/playlist/AddTracksPicker.tsx`: virtualized, searchable library list with add/remove toggles; replaces the panel body.
  - Undo for removing a track, moving a track and deleting a playlist, as an in-panel notice bar (6 seconds). It lives inside the sheet on purpose: a toast outside a modal Radix sheet cannot be tapped, and tapping it would dismiss the sheet. Deleting a playlist no longer uses the browser `confirm()`.
  - `src/hooks/useUserPlaylists.ts` gained `moveItem` (exported helper), `moveTrack`, `moveTrackById` (id-based, safe against ids that do not resolve), `setPlaylistTracks` (used by Undo) and `restorePlaylist` (Undo for delete). `renamePlaylist` now has UI. Tests: `src/hooks/useUserPlaylists.test.ts`.
  - The Queue tab lost its per-row × for removing from the playing playlist; its "Playing <name>" banner now has Edit (opens the editor) and Library (back to the full library). Row + buttons and other small controls in the panel were enlarged to 36–44px tap targets.
  - Playlists resolve against the whole library (`libraryTracks` prop = `verifiedTracks`), not the queue, because while a playlist plays the queue is that playlist.
- **Play in the playlist's own order** (`src/hooks/usePlayer.ts`): new third argument `options.orderedContextKey` (the active playlist id, or null). While non-null, "shuffle off" means the given order instead of `sortSequential`; entering a playlist starts at its first track with shuffle off; leaving restores the listener's shuffle setting and keeps the playing track. New `playFromContext({ shuffle?, startTrackId? })` and `requestContextStart(key, start)`; `MobilePlayer.handlePlayPlaylist` uses them.
- **Bug found and fixed in `usePlayer`**: the effect meant to keep the same track current when the playlist changed never worked, because an earlier effect overwrote the remembered track id in the same commit. It is replaced by a render-time adjustment (React's "adjust state when a value changes" pattern) keyed on the previous playlist array, so no render commits with the index pointing at the wrong track. Visible effects: toggling shuffle no longer swaps the playing track; in sequential mode newly resolved tracks no longer shift playback; after a dislike (remove and skip) playback lands on the true next track instead of skipping one; reordering or removing tracks in a playing playlist keeps the current track (if the current track itself is removed, the next one slides in). Tests: `src/hooks/usePlayer.test.ts`.
- **Verification and its limits**: 58 unit tests passing across 5 files; typecheck (`npm run typecheck`) 0 errors. Driven in headless Chromium at 390×844 with touch emulation against the demo crate: rail → Label picker → apply → save as playlist → open editor → drag reorder (mouse and touch, including auto-scroll across 25 rows) → Undo → Move to position → remove → Undo → rename → add from library → Play in order → queue banner → back to library, with no page errors. NOT tested on a real iPhone. The sandbox has no network, so tracks could not resolve: audible play-in-order was verified only by unit tests and by the first track shown. Lint and build were run by the lead (result in `memorystate.md`).
- **Still open**: nothing is merged; merging ships the frontend and, via CI, the two audio functions. Direct audio is still not verified in production, and Decks mode (planned, not built) is blocked on that. The mobile UX audit backlog in `FUTURE.md` is unchanged except a note on M3 (the playlist panel's tap targets are done; M3 is not ticked). B5 is specified, not built. `docs/CODEBASE-FUNCTIONS.md` is still stale. Playlists are still localStorage-only.

### 2026-11-21 — Demo crate, link page, direct-audio rework, blank-queue fix (`c980540`); research for filters, playlist editor and Decks
- **Branch state**: `claude/check-out-jkrunj` carries two commits not yet on master: `0e24a87` (virtualized playlist, search overhaul, user playlists) and `c980540` (everything below).
- **Demo crate** (`src/data/demoCrate.ts`): 25 real electro and techno records (Kraftwerk, Cybotron, Drexciya, Model 500, Jeff Mills, Robert Hood, Basic Channel, and others). Offered on the title screen only while the library is empty; the `?demo` deep link loads it directly. Session-only: ids start with `demo-`, never written to `discogs_track_cache` or localStorage, and any real import or cloud load replaces them. No hardcoded YouTube ids (the search chain resolves them); covers are generated SVG data URIs; the header shows "Demo crate · Electro & Techno".
- **Blank-queue bug fixed** (`MobilePlaylistSheet.tsx`): the virtualizer's scroll element was a ref. The Sheet content mounts through a portal after the parent's layout effect, so a quiet library rendered zero rows. The scroll element is now held in state (callback ref).
- **Direct audio rework**: `invidious-audio` now races the vetted Invidious list, then Piped (`/streams/{id}`), within about 8s and prefers m4a. `yt-dlp-audio` returns 501 `yt_dlp_unavailable` immediately on Supabase. Client `useDirectAudio` asks both in parallel; probe timeout raised from 5s to 9s. NOT yet verified in production (the sandbox has no egress).
- **CSP** (`vercel.json`): added `font-src 'self' data: https://fonts.gstatic.com` (Space Grotesk and Playfair were blocked in production) and `media-src 'self' https:` (direct streams were blocked).
- **`supabase/config.toml`**: `verify_jwt = true` for `invidious-audio` and `yt-dlp-audio`, matching the deployed setting, so the CI deploy-by-name cannot flip them.
- **Link-in-bio page**: `public/links.html`, served at `/links` through a rewrite in `vercel.json`.
- `tsconfig.app.json` lib raised to ES2021 (`Promise.any`).
- An Instagram story kit (3 frames, 1080x1920) was produced outside the repo.
- **Research findings**:
  - YouTube IFrame API: `setPlaybackRate` rounds an unsupported rate "to the nearest supported value in the direction of 1". A vinyl-style pitch of +/-8% is therefore impossible on the iframe engine; it works only on the direct `<audio>` engine (`playbackRate` with `preservesPitch=false`).
  - Playlist editing patterns (Spotify, Apple Music): explicit edit mode; remove control on one side and drag handle on the other; a non-drag alternative (move up/down); the wording "Remove from playlist"; undo after removal; stable playback while editing; entries modelled with stable ids and positions.
  - Long facet lists: show the top 4-6 values per facet, hide the rest behind "show more" or a search-within-filter; show applied filters as removable chips.
- A read-only mobile UX audit produced the backlog now in `FUTURE.md` "Now". None of it is fixed.

### 2026-11-11 — Playlist UX pass: virtualization (D2), search overhaul, user playlists (NEW)
- **Confirmed deployed before starting**: prod frontend READY at `da95f12`; `youtube-search` **v15** deployed *by the CI workflow* (entrypoint path is a GH Actions runner), so the duration-filter fix from `644aa78` is live. `invidious-audio`/`yt-dlp-audio` still verify_jwt=true — the by-name deploy guard did its job.
- **D2 virtualization DONE** — the sheet rendered every row: a 1800-track queue mounted ~1800 DOM rows and fired ~1800 cover requests on open. Now `@tanstack/react-virtual` over a plain overflow container (not Radix ScrollArea, so the virtualizer owns a real scroll element and mobile momentum scrolling is native). **Measured: 1800 tracks → 22 rows mounted**, 12 scroll jumps in 876ms, window stays ~30.
- Also killed the per-row `playlist.indexOf(track)` (O(n²) per render — 2ms at 1800, but ~60ms at 10k) via an id→index Map; added `loading="lazy"`/`decoding="async"` to covers.
- **Search overhaul**: was title+artist only and un-debounced. Now spans title/artist/album/label/year, multi-term (all terms must match, any field any order), 150ms debounce, clear (×) button, and an empty state with a one-tap "clear search & filters". **Verified: "transmat" → 225 matches, "1994" → 40** — both returned nothing before.
- **User playlists (NEW)** — `useUserPlaylists` hook, localStorage-backed, storing track IDs not copies (a 500-track playlist is a few KB and can never go stale against library metadata). Shape matches a future `user_playlists` table so the Supabase move is transport-only (C1).
  - Sheet now has Queue / Playlists tabs; create, delete, play, add/remove track.
  - Per-row `+` opens an inline picker (existing playlists + "New playlist…"); inside an open playlist the affordance flips to `×` = remove.
  - "Save these N as…" turns a search/filter result into a playlist in one tap.
  - **Playback design**: playing a playlist narrows `filteredTracks` in MobilePlayer rather than calling `setPlaylist` — usePlayer re-merges `initialTracks` on every library update and would clobber a hand-set list. Shuffle/skip/verification keep working untouched. Deleting the active playlist falls back to the library.
- **Verified in a real browser** (Playwright, 390×844, 1800-row CSV through the actual import path): build playlist from rows → play → queue narrows to 3 → "Playing from" banner → exit → back to 1800. Zero page errors.
- Fixed en route: Playlists tab header was reporting queue stats ("40 of 1800 tracks") under a playlist heading.
- Still open (unchanged): `invidious-audio` instance list is rotten so direct audio never engages and the pitch fader stays inert against the iframe; rotate Discogs consumer secret; `SESSION_SECRET` (E3); B5 spec'd not built.

### 2026-10-27 — Header refreshed; edge-fn deploys moved to GitHub Actions (no laptop needed)
- Current State header was stale (still claimed master at `71463b9`); corrected to `c613180` with the real prod Vercel deployment and the v10-vs-repo gap on `youtube-search` spelled out.
- **New `.github/workflows/deploy-edge-functions.yml`**: deploys edge functions from CI so a local Supabase CLI is no longer required. Push to master touching `supabase/functions/**` deploys only the function dirs that changed in that push; manual run takes space-separated names. **Always deploys BY NAME** — a bare `supabase functions deploy` would flip remote `invidious-audio`/`yt-dlp-audio` from verify_jwt=true to false (config.toml says false for all nine), so blanket deploys are structurally prevented. `_shared` changes emit a warning instead of guessing dependents. Needs one repo secret: `SUPABASE_ACCESS_TOKEN`.
- Project ref hardcoded in the workflow deliberately: it is the hostname of every request the public site already makes, so it is not a secret; only the token is.

### 2026-07-20 — Wrong-link diagnosis & repair; source toggles fixed; per-source cloud reload (per Carlos)
- **Wrong links root-caused** (user screenshots: a track playing at 0:05 total; another showing the PREVIOUS track's 5:53 duration):
  1. **Search chain accepted junk**: the scrape tier took the first `videoRenderer` on the page — which can be a 5s teaser/Short — and no tier considered duration at all. Once persisted to `youtube_videos` (keyed artist+title), a bad ID replays forever. FIX (`youtube-search`): all quota-free tiers now parse durations (scrape `lengthText`, Invidious `lengthSeconds`, Piped `duration`, API ISO8601); sub-60s results dropped when the expected track is ≥90s (or unknown); scoring adds a duration-closeness term (±15% → +5, ±40% → +2, ≥2x/half → −5) using new `durationSeconds` request field the client sends from real Discogs tracklist durations (240 placeholder omitted).
  2. **Duration cross-stamping**: on skip, the persist-duration effect ran with the NEW `currentTrack` while `playerDuration` still held the OLD video's length → new track stamped (and DB-cached) with the previous track's duration. FIX (`MobilePlayer`): stamp only when `playerRef.getVideoData().video_id` matches the current track's video, and never stamp <30s.
  3. **Bad-link auto-repair**: when a playing "track" reports <30s against a ≥90s (or unknown) expectation, it's routed through the error-150 recovery once per track — cached `youtube2` candidate first, else forced re-search (`refresh:true` overwrites the poisoned `youtube_videos` row). Existing poisoned links self-heal on next play.
- **Playlist source toggles fixed**: chips were gated on sources present in the FILTERED playlist — toggling Collection or Wantlist off removed its chip (one-way door). New `availableSources` prop computed from the full library keeps both chips visible; last-active-source still can't be disabled.
- **Settings → per-source reload**: "Reload collection" / "Reload wantlist" buttons re-pull that source's rows from `discogs_track_cache` (fresh rescan links, imports from another device), rebuild the local slice, and let placeholders re-expand. OAuth Re-sync/Rescan untouched.
- **Loading path quick-check**: initial DB load (placeholder-drop for expanded releases, cache re-apply, chunked upserts) reviewed — sound. One consequence of the duration bug: previously-stamped wrong durations live in `discogs_track_cache` rows; they self-correct when a track plays (stamp guard now correct) or via the <30s auto-repair, no migration needed for now.
- **SHIPPED**: merged to master (fast-forward, `644aa78`) with Carlos's go-ahead → Vercel production deploy `dpl_ERPEjq3na8J6DCHHk1n3vPWpAfHg` READY at https://discogs-stream.vercel.app. Verified on the merged tree before pushing: tests 9/9, typecheck 0, build OK.
- ⚠️ **`youtube-search` edge fn STILL NOT DEPLOYED** — the duration-filter/scoring change is in git + prod frontend, but the deployed fn is still v10 without it. Four MCP deploy attempts across two sessions all returned "requires approval" (non-interactive remote session can't grant it). Deploy from a session with the CLI: `npx supabase functions deploy youtube-search` (remote `verify_jwt` is currently **false** — the CLI reads config.toml which also says false, so no drift). Until then only the REPAIR half is live (cross-stamp guard + <30s auto-repair, both client-side); the PREVENTION half (never pick a Short in the first place) waits on this deploy.
- 🧹 Found on master during the merge: `src/hooks/useDirectAudio 2.ts` — a byte-identical, zero-import duplicate of `useDirectAudio.ts` (macOS " 2" copy artifact) committed by the local session in Pass 2. Harmless but dead; left in place rather than deleted unilaterally since another session created it. Delete when convenient.
- To-do carried: B5 spec'd above for a future release (NOT built); rotate Discogs consumer secret; `SESSION_SECRET` (E3); refresh `invidious-audio` instances so direct audio engages; delete the duplicate hook file.

### 2026-07-20 — Repo↔prod drift on youtube-search synced back into git
- Status check found deployed `youtube-search` v10 AHEAD of the repo: the deploy-and-verify session had refined the chain during live verification — Invidious + Piped instances now raced via `Promise.any` (old sequential loop cost 5s per dead instance, up to 25s), a shared 20s wall-clock budget across the quota-free tiers, and a "7b" embeddability probe (1-unit `videos.list` check filters non-embeddable/deleted IDs from quota-free results before they're persisted; best-effort, keeps originals on probe failure). None of that was committed — a future repo deploy would have silently reverted it.
- Deployed v10 source pulled via management API and committed verbatim to `supabase/functions/youtube-search/index.ts`. `track-cache` v12 checked too: byte-identical to repo, no drift.
- Also noted from prod logs: `yt-dlp-audio` 500s instantly and `invidious-audio` 500s after ~7s on every direct-audio probe (its own instance list is as rotten as youtube-search's was). Client handles it (3-fail session-off → iframe), but refreshing/racing `invidious-audio`'s instances is the obvious next fix if direct audio should actually engage.
- `claude/check-out-jkrunj` restarted from master (`71463b9`) per merged-PR protocol; sync committed there.

### 2026-07-19 — MERGED PR #20 (parallel cloud session) into master
- Reconciled the parallel session's branch `claude/check-out-jkrunj` (3 commits: quota-chain rebuild, 1000-row cap removal, B2 facets) with local pass-2 work. Only memorystate.md conflicted (log union below); code auto-merged.
- ⚠️ Their session could NOT deploy `youtube-search` + `track-cache` (no token in remote sandbox) — deploying + live-verifying now from this session.

### 2026-07-17 — PASS 2 complete: blocker fixed, shipped, code-split. Cycle closed.
- **Error-checker (dedicated Sonnet) verdict on the feature batch**: 1 BLOCKER + 1 MEDIUM, everything else explicitly clean (probe races, engine exclusivity, whitelist bypasses, CI lockfile sync all verified).
- **BLOCKER fixed**: original probe design mounted NEITHER engine while probing → up to 5s of silence on every track change. New design: iframe plays immediately, direct engine takes over at the elapsed position (`initialSeek` applied on `loadedmetadata`). **MEDIUM fixed**: mid-track direct-stream failure now resumes the iframe at the elapsed position (`iframeResumeAtRef` + seek in onReady) instead of restarting at 0:00.
- **Shipped** `4eed9e2` (the full feature batch) → master auto-deployed to production (READY, verified via API) + `development` branch pushed for the preview environment.
- **Pass-2 optimization (D1)**: route-level lazy loading (Auth/Library/NotFound) + manualChunks (react-vendor 160 kB, supabase 170 kB) — main chunk **712 kB → 312 kB** (gzip ~209 → ~100 kB), 500 kB warning gone, vendor chunks now cache across deploys. Extension build untouched and green.
- Production build boots (vite preview 200, title renders). All checks green: typecheck 0, tests 9/9, lint 0 errors, both builds.
- **Loop status**: docs → baseline → cleanup → review → security → features → review → fix → ship → optimize → ship. Next cycle candidates: B2 crate filters, B3 cue preview, C1 state bridge, remaining Phase C/D/E roadmap items. Open user actions: rotate Discogs consumer secret; rebuild the Chrome extension locally (`npm run build:extension` + reload) to pick up the panel fixes.

### 2026-07-18 — Quota failsafes rebuilt; 1000-row cap removed; random start + skip autoplay (per Carlos)
- **Root cause of the quota message**: the chain's quota-free tiers were both dead in production — yt-dlp can't spawn subprocesses in Supabase's edge runtime (instant fail), and the 2024-era Invidious list (puffyan/kavin/snopyta/lunar — all shut down) cost timeouts then failed. Nearly every search fell through to the official API and burned quota.
- **Chain rebuilt** (`youtube-search` edge fn): yt-dlp (kept first — works if ever self-hosted) → **YouTube results-page scrape** (NEW: parses videoRenderer blocks from ytInitialData; quota-free, key-free, no third-party instance to rot; parser unit-verified incl. escaped quotes + dedupe) → Invidious (refreshed 2026 list: inv.nadeko.net, yewtu.be, f5.si, nerdvpn.de, melmac.space; capped to 2 query variants) → **Piped** (NEW: adminforge.de, private.coffee, reallyaweso.me) → official API strictly last. Weekly rescan inherits the new chain automatically (it invokes youtube-search).
- **NOTE — could not live-verify instance liveness or the scrape from the dev sandbox (egress blocked, 000s); needs a prod invoke test after deploy.**
- **Deploy status**: Vercel preview auto-deployed off the branch push — `dpl_2L6UyCZ8QvzKaMWP2gPoQ6yJDQYT` READY at https://discogs-stream-git-claude-chec-aad011-carlosfranzettis-projects.vercel.app (commit `8205be9`). ⚠️ Supabase edge fns `youtube-search` + `track-cache` NOT yet deployed — MCP deploy required interactive approval unavailable in the remote session, and no `SUPABASE_ACCESS_TOKEN` for CLI. Until they're deployed, prod still runs the old chain/cap: deploy via `npx supabase functions deploy youtube-search track-cache` (or approve the MCP deploy), preserving remote verify_jwt (youtube-search=true, track-cache=false — config.toml says false for both; CLI deploy would flip youtube-search, which still works since clients send the anon JWT).
- **1000-track cap removed**: `track-cache` `get` was one select → PostgREST silently caps at 1000 rows, truncating bigger collections on return visits. Now pages internally 1000/batch until exhausted, ordered by track_id (stable key), no total cap. Client `upsertTracks` chunked 500/req (was POSTing the whole collection in one body, debounced). Cover-art batch `.in()` chunked 200 ids/req (URL overflow + same 1000-row cap).
- **Random start**: `usePlayer` isShuffle now defaults TRUE (code had drifted from CLAUDE.md) and the initial playlist state is shuffled — index 0 is a different random track every load.
- **Skip autoplay**: replaced the one-shot 200ms enforce-autoplay check with a ~3s retry loop (300ms × 10) — the old check gave up if the iframe was still remounting after the direct-audio engine unmounted on skip, leaving the next track silent.
- **Copy fixes**: QuotaBanner "Demo mode — YouTube quota exceeded" → "YouTube API quota reached — quota-free fallback search active"; player status row "Streaming via Invidious" → "API quota reached — using fallback search".
- DB persistence + weekly rescan verified untouched: client still upserts youtube1/youtube2 + working_status per track; `youtube_videos`/`search_cache` writes in the edge fn unchanged; pg_cron rescan `0 4 * * 0` intact.
- Verified: tests 9/9, typecheck 0 errors, lint 0 errors, build OK.

### 2026-07-17 — Memorystate synced to post-ship reality; B2 crate-digging filters implemented
- Current State header rewritten: Pass 1 + Phase A + B1 are committed/pushed/deployed (`4eed9e2` on master), not "local and uncommitted" as the stale header claimed; Phase A marked DONE, B1 checked off
- **B2 implemented** (`MobilePlaylistSheet`, display-only like search so playlist indices stay correct): funnel chip toggles facet rows — genre / label / decade / country — built from the loaded playlist (top 12 per facet by frequency, counts shown). OR within a facet, AND across facets; active-filter count on the funnel chip; Clear-filters action; header flips to "X of Y tracks" and the A4 runtime total tracks the filtered view. No style facet: Discogs styles fold into `genre` at ingest (`genres[0] || styles[0]`), noted in roadmap
- Facets with <2 distinct values self-hide (nothing to dig through); 'Unknown' genre/label and year 0 excluded from chips
- Verified: tests 9/9, typecheck 0 errors, lint 0 errors/15 warnings, build OK. CLAUDE.md filter section updated

### 2026-07-17 — Parallel agents landed; B1 wired; SECRET LEAK caught & fixed in prod
- **Opus agent #1 (extension)**: all 6 review findings fixed — CompactPlayer volume/mute now drives the YT player; single `usePitch` lifted into PanelApp (new `PitchControl` type) passed to CompactPlayer + NowPlayingView; auto-load effect re-runs when tracks arrive (with once-per-release guard); `.catch` on every dbSet/dbDelete in crates/playlists/carts; no-empty lint error fixed; auto-skip uses `skipNextRef`. typecheck/lint/test/build/build:extension all green.
- **Opus agent #2 (marketplace/CI)**: `discogs-public` now handles `{path}` with a strict whitelist (`/marketplace/stats/\d+`, `/database/search?` with param whitelist q/type/genre/style/year/format/per_page), 24h cache under `discogs-public:path:*` keys; new `useWantlistPrices` hook (1 req/s queue, dedupe, Map+version); `.github/workflows/ci.yml` (npm ci → test → lint → typecheck → build).
- **B1 UI (main agent)**: playlist sheet requests prices for open-sheet wantlist rows (cap 40) and shows lowest-price badges (`$X.XX`, tooltip = num for sale).
- **Deployed + E2E-tested `discogs-public`**: stats ✓ (real data), search ✓, non-whitelisted path → 400 ✓, legacy release_id ✓.
- **🔴 Security catch during E2E**: Discogs echoes the request query string — including our consumer key+secret — back in `pagination.urls`, and the proxy passed it straight to clients (and into the 24h cache). Fixed (strip `pagination.urls` before cache/response), tainted cache rows purged via SQL, redeployed, re-tested clean. ⚠️ Recommend rotating the Discogs consumer secret (was exposed for ~minutes on a just-created endpoint).
- Dedicated Sonnet error-checker now reviewing the full uncommitted diff before ship.

### 2026-07-17 — Phase A IMPLEMENTED (direct audio, Media Session, failover, totals, pitch) + parallel agents dispatched
- **A1**: `useDirectAudio` + `DirectAudioPlayer` restored from git history (with new `onAudioElement` callback + `preservesPitch=false` turntable behavior). MobilePlayer now probes yt-dlp/Invidious per video (5s race, per-video failure memory, session-off after 3 consecutive fails) and mounts `<audio>` instead of the YT iframe when a direct stream resolves; iframe remains the fallback engine. Seek/duration/ended routed per engine.
- **A2**: new `useMediaSession` hook — lock-screen metadata/artwork + play/pause/next/prev/seekto handlers.
- **A3**: `handlePlayerError` now tries the cached `youtubeCandidates` alternate (youtube2) before any network re-search (new `candidateTriedRef` stage before the search stage).
- **A4**: playlist sheet header shows total runtime of the visible queue (h:mm / m:ss).
- **A5**: ±8% `PitchSlider` (shared with extension) rendered under the timeline when the direct engine is live; single `usePitch` instance attached via `onAudioElement`.
- **Parallel agents (per Carlos)**: Opus agent #1 fixing the 6 extension review findings (CompactPlayer volume, pitch-state lift into PanelApp, auto-load deps, IndexedDB catches, no-empty lint error, stale skipNext); Opus agent #2 fixing the discogs-public `{path}` contract (HIGH — marketplace/similar dead) + `useWantlistPrices` hook + CI workflow. A dedicated Sonnet error-checker runs after they land.
- **Sonnet review pass 2 findings (7)**: logged; #1/#2 assigned to agents; remainder in agents' scope. Review also confirmed clean: discogsSync, discogs-auth/api, youtube-search chain, core hooks.
- Verified mid-flight: typecheck 0 errors, tests 9/9.

### 2026-07-17 — Suggestions subagent returned: found a P0 panel crash + a broken typecheck; all 9 type errors fixed
- **The root `tsc --noEmit` was checking NOTHING** (`tsconfig.json` has `files: []`) — every earlier "tsc clean" was hollow. Added `npm run typecheck` → `tsc -p tsconfig.app.json --noEmit` (now genuinely 0 errors).
- **P0 fixed**: `PanelApp.tsx:294` passed undeclared `audioRef` → ReferenceError crash of the extension's DEFAULT tab on load (prop is optional in NowPlayingView; removed).
- Also fixed: MobilePlayer media-union narrowing (3 errors — `strict:false` breaks null-discriminant narrowing; used `'youtubeId' in media`), duplicated SourceType (MobilePlaylistSheet now imports from SourceFilters), missing YT typings (`origin`/`host` playerVars, `setPlaybackRate`/`getPlaybackRate`).
- Suggestions section rewritten as v2 (see above): pitch slider is inert without direct audio (top pick reinforced); wantlist prices now mostly a port job from extension's `useMarketplace`; 2 new S-effort wins (candidate-failover, set-length totals); extension↔PWA state split flagged.
- Verified: typecheck 0 errors, tests 9/9, build OK.

### 2026-07-17 — Supabase hardening deployed + verified live; suggestions subagent running
- Deployed `track-cache`/`track-media`/`youtube-rescan-weekly` via `npx supabase functions deploy`; RLS migration was already applied remotely; `run-migration` never existed remotely
- All three new guards verified against production with curl (401/401/ok — see checklist above)
- Note: remote `youtube-search`/`invidious-audio`/`yt-dlp-audio` run with `verify_jwt=true` (differs from config.toml's false) — works because the client invokes with the anon-key JWT; leave as-is
- Background Sonnet subagent dispatched to expand the Suggestions section (re-rank vs the new Chrome extension, add code-grounded candidates)

### 2026-07-15 — Pass 1 SHIPPED: committed, pushed, auto-deployed to production
- Local dev server verified in browser (title screen renders, HTTP 200) before ship
- Rebased onto 2 remote commits (new Chrome extension: side panel/crates/carts/pitch/marketplace) — verified extension code has zero imports of the deleted files; full test/tsc/build green on merged tree
- Committed as `f384d8c`, pushed to origin/master
- ⚠️ Vercel Git integration auto-deployed the push to **PRODUCTION** (master = production branch; every push does this). Deployment `dpl_7VWETVaY83Hipt7hsoKmtqX9BNS5` READY in ~21s → https://discogs-stream.vercel.app (200, title renders). A separate preview deploy was moot (same commit already live); local `vercel` CLI token is expired anyway (`vercel login` needed for manual deploys).
- Frontend-only deploy is SAFE with the security changes (client's extra `session` field is ignored by the old deployed edge functions). The Supabase side is still pending — see Deploy-time checklist: `supabase db push` (youtube_videos RLS), `supabase functions deploy track-cache track-media youtube-rescan-weekly`, `supabase functions delete run-migration`.

### 2026-07-15 — Pass 1, Phase 6: Suggestions written, final verification green
- 10 ranked feature/optimization candidates recorded above (top pick: rewire direct-audio + Media Session API into MobilePlayer)
- Final full verification: tests 9/9, tsc clean, lint 0 errors, build OK
- Pass 1 of the LOOPY loop complete. Next cycle: run LOOPY.md phases against this state.

### 2026-07-15 — Pass 1, Phase 5: Security audit (Fable) → 4 fixed, 3 logged
**Fixed in repo (take effect on next `supabase functions deploy` / `db push`):**
1. **HIGH** `youtube_videos` table had NO RLS — anon key could read/write/poison the search cache (rewrite `video_id` per artist/title for every user). New migration `20260715000000_lock_down_youtube_videos.sql` (service-role-only, matches `search_cache` pattern; only the `youtube-search` fn touches it).
2. **HIGH** `run-migration` edge fn: obsolete unauthenticated service-role SQL runner (one-shot for a table that exists). DELETED from repo + config.toml. ⚠️ Also delete the deployed copy: `supabase functions delete run-migration`.
3. **HIGH** `youtube-rescan-weekly` had no inbound auth (verify_jwt=false + no header check) — anyone could burn YouTube quota. Now requires `Authorization: Bearer <service_role_key>` (pg_cron job already sends it).
4. **MEDIUM** `track-cache` upsert/delete and `track-media` upsert accepted any `owner_key`/`discogs_username` — Discogs usernames are public ⇒ cache wipe / YouTube-ID poisoning of OAuth users. Now: `csv-*` capability keys pass (unguessable), username keys require valid HMAC session for that exact username. Client `useTrackCache` threads the session token from `discogs_session_v2`. ⚠️ Deploy function + client TOGETHER, else OAuth-user writes 401 (CSV users unaffected).
5. **LOW** `_shared/session.ts` HMAC compare was `!==` (timing-leak) — now constant-time XOR compare.

**Logged, not fixed (design decisions):**
- `release_cover_art` is world-writable by anon (by design — client-side scraper writes directly). Poisoning vector for cover URLs (cosmetic, CSP-constrained img-src). Proper fix: route writes through `discogs-public` fn, then lock RLS to service-role.
- `SESSION_SECRET` falls back to `SUPABASE_SERVICE_ROLE_KEY` as HMAC secret. Works, but set a dedicated `SESSION_SECRET` env on the functions and remove the fallback (rotating either then has isolated blast radius).
- CSP still whitelists Bandcamp frame/media sources though no Bandcamp embed renders anymore — harmless; tighten when Bandcamp's fate is decided.

**Verified clean:** production bundle contains no secrets (anon key only, expected); `user_tokens` RLS deny-all + tokens never in localStorage (legacy key actively wiped); `discogs_track_cache`/`track_media_links`/`search_cache` service-role-only; `rescan_log` read-only to clients; CSP solid (frame-ancestors self, object-src none, connect-src supabase-only).
**Post-fix verification:** tests 9/9, tsc clean, build OK. Deno not installed locally — edge fn changes need `deno check` / staging invoke at deploy time.

### 2026-07-15 — Pass 1, Phase 4: Sonnet code review → 3 findings, all fixed
- **HIGH (fixed)** `useBackgroundVerifier.ts`: self-perpetuating `setTimeout(processNext, 500)` chains leaked on every effect re-run (which happens after nearly every resolved track — `tracks` prop changes reference). Fix: `disposed` flag + timeout id cleared in effect cleanup; orphaned closures no longer reschedule. Worst case before fix: hundreds of immortal timer chains during a large CSV import.
- **MEDIUM (fixed)** `useTrackCache.ts` `applyCachedMetadata`: `row.working_status || track.workingStatus` always let the stale cached status overwrite the live verifier result, dimming already-resolved tracks mid-import. Fix: live `'working'` status is never downgraded by cache re-application.
- **MEDIUM (fixed)** `package-lock.json` drifted from `package.json` (baseline-browser-mapping 2.9.19 vs ^2.10.43, caniuse-lite too) — `npm ci` hard-failed (reproduced by reviewer in isolation). Fix: `npm install` re-sync, 0 vulnerabilities.
- Reviewer verified clean: MobilePlayer audio-bleed/auto-skip logic, usePlayer (the eslint `currentIndex` dep warning is intentional and safe), useAudioController refs, discogsSync soft-delete diff, both hot edge functions, and zero dangling imports from the dead-code sweep.
- Post-fix verification: tests 9/9, tsc clean, build OK, lint 0 errors/12 warnings (was 14 — dead files carried 2)

### 2026-07-15 — Pass 1, Phase 1: Docs synced to post-cleanup reality
- **CLAUDE.md**: playback description corrected (YouTube IFrame is the only live path), removed-file references purged from data flow / patterns / structure tree, Media Provider note updated (bandcampEmbedSrc is data-only)
- **README.md**: `npm run preview` fix, structure tree updated, real theme names (Dark/Midnight/Neon Orange/Cyberpunk), Bandcamp claims corrected, Jul 2026 updates section added
- **docs/CODEBASE-FUNCTIONS.md**: 8 dead-file sections removed, useTheme/useSettings entries corrected, "last synced" stamp added
- **PRD.md / TDD.md**: implementation-status / as-built deviation notes added (no Zustand; no live direct-audio path)

### 2026-07-15 — Pass 1, Phase 3: Dead code removed (all green after)
- **Batch 1** (independently dead, zero imports): `CSVUpload.tsx`, `DiscogsConnect.tsx`, `NavLink.tsx`, `useDiscogsYouTubeResolver.ts`
- **Batch 2** (dead Player tree — Player.tsx imported by nothing, sole consumer of the rest): `Player.tsx`, `PlaylistSidebar.tsx`, `TrackInfo.tsx`, `PlayerControls.tsx`, `Timeline.tsx`, `AlbumArt.tsx`, `BandcampPlayer.tsx`, `DirectAudioPlayer.tsx`, `useDirectAudio.ts`
- **Batch 3**: `LEGACY/` (13 tracked files: old Gemini CI workflows, Apr-2026 instructions, stale test CSV) + stray `.DS_Store` files (already gitignored)
- Verified after EACH batch: `npm test` 9/9, `npx tsc --noEmit` clean, `npm run build` OK
- Post-removal rescan: no newly-dead (transitively orphaned) files remain
- ⚠️ Consequence made explicit: Bandcamp playback and direct-audio (yt-dlp/Invidious `<audio>`) had NO live UI path even before removal — edge functions `yt-dlp-audio` / `invidious-audio` remain server-side, currently unconsumed. Rewire-or-retire decision logged in Suggestions.

### 2026-07-15 — Pass 1, Phase 0: Baseline captured
- CLAUDE.md audit completed earlier this session (8 fixes: preview cmd, keyboard shortcuts, rescan fn, 4 DB tables, diff-sync pattern, structure tree, testing, theme gotcha)
- Green baseline established (tests/lint/build above) BEFORE any dead-code removal
- Dead-code import graph mapped (grep-based zero-import scan + transitive closure from Player.tsx)

## Superseded: Current State snapshot (last updated 2026-11-11)

Moved verbatim from the old `memorystate.md` header when that file was restructured on 2026-11-21.

- **Branch**: `origin/master` at `da95f12` (Node 26 bump; contains PR #21/#22, the CI deploy workflow and the whole wrong-link pass). Work branch `claude/check-out-jkrunj` restarted from it.
- **Prod frontend**: Vercel production READY at `da95f12` (`dpl_3wuStn4W38PuEpbFpNaSnhQjmsfu`) on https://discogs-stream.vercel.app.
- **Prod edge fns**: `youtube-search` **v15**, deployed BY CI (GH Actions runner entrypoint) and including the duration filter/scoring; `track-cache` v14. `invidious-audio`/`yt-dlp-audio` remain verify_jwt=true.
- ⚠️ **verify_jwt drift to respect before any blanket deploy**: `config.toml` says `false` for ALL nine functions, but remote `invidious-audio` and `yt-dlp-audio` are `true`. A bare `supabase functions deploy` (no function name) would flip those two to no-JWT. Always deploy functions **by name**.
- **Tests**: 9/9 passing · **typecheck** (`tsc -p tsconfig.app.json`): 0 errors · **Lint**: 0 errors / 15 warnings (shadcn boilerplate + 1 intentional deps-array) · **Build**: OK (code-splitting still the top optimization candidate)
- **Shipped 2026-07-17** (`4eed9e2`, auto-deployed to prod via Vercel Git integration): Phase A complete (A1 direct audio, A2 Media Session, A3 candidate-failover, A4 set-length totals, A5 pitch fader) + B1 wantlist price badges + extension review fixes + `discogs-public` path proxy + CI workflow
- **Supabase side**: hardening deployed + live-verified 2026-07-17 (RLS migration synced; `track-cache` v7 / `track-media` v6 / `youtube-rescan-weekly` v7; 401 guards verified against prod)
- **Live app shape**: single `MobilePlayer` at `/` — direct-audio `<audio>` engine (yt-dlp/Invidious probe) with YouTube IFrame fallback; `/library` standalone page, `/auth` Discogs OAuth; Chrome extension side panel shares hooks
- **2026-07-18 on `claude/check-out-jkrunj`**: B2 crate-digging filters; youtube-search chain rebuilt (yt-dlp → **YouTube scrape** [new, quota-free primary] → Invidious [refreshed list] → **Piped** [new] → API last); track-cache `get` pages internally (1000/batch, **no cap** — was silently truncating >1000-track collections); client upserts chunked 500/req; cover-art `.in()` chunked 200/req; shuffle default ON + shuffled initial playlist (random start every load); autoplay-on-skip retry loop
- **Open items**: rotate Discogs consumer secret (brief `pagination.urls` exposure 2026-07-17, leak itself fixed); dedicated `SESSION_SECRET` env (E3); next up B3 cue preview / B4 similar-source wiring / C-phase structure work

## Superseded: Suggestions v2 (2026-07-17)

Moved verbatim. Top priorities 1-5 were all delivered (see the note at the top of this file); items 6-12 and the enormous-collections list live on in `FUTURE.md` (Roadmap and Ideas parking lot).

## Suggestions — v2 (2026-07-17, Sonnet deep-dive re-rank; carried between loop cycles)

### Top priorities (re-ranked with the Chrome extension in the picture)
1. **Direct audio + Media Session API into MobilePlayer** (M/L) — now UPGRADED from "nice UX" to "unblocks shipped features": the extension's DJ pitch slider (`usePitch.ts`) is functionally inert against YouTube (±8% snaps to YT's fixed rate set → always 1.0) and only works against a real `<audio>` element. `useAudioController.attachAudioElement` is already built and waiting. Reference impl recoverable: `git show f384d8c^:src/hooks/useDirectAudio.ts`.
2. **Crate-digging filters** (S/M) — genre/label/year/country fully cached per track but the player only sorts, never filters. Complementary to (not duplicated by) the extension's `useSimilarReleases` marketplace discovery.
3. **Wantlist price awareness** (now S, was M) — LARGELY BUILT by the extension: port `useMarketplace.getBulkStats` + a price badge into the PWA wantlist rows. Clearest "port, don't rebuild" win.
4. **Free candidate-failover** (S, NEW) — on YouTube error 150/101, `handlePlayerError` re-searches the network but never tries the already-cached `track.youtubeCandidates[1]` (youtube2 column). Zero-cost, zero-quota retry sitting unused.
5. **Set-length totals** (S, NEW) — durations are tracked and even corrected from real YT playback, but no surface shows total runtime of a crate/playlist/filtered list. DJs think in minutes, not track counts.

### Enormous collections/wantlists (2026-07-18 look-in; caps removed, these are the next bottlenecks)
- **localStorage is the next hard ceiling** (~5MB): a 10k-track collection's JSON blows it and writes start throwing silently. Move the offline cache to IndexedDB (the extension's `src/lib/db.ts` is a ready pattern) with localStorage fallback for small sets.
- **Progressive hydration**: track-cache `get` now returns everything, but the client waits for the full payload before first render. Stream page-by-page into state (first 1000 → instant player, rest in background).
- **Virtualize the playlist sheet** (roadmap D2): 10k unvirtualized rows will jank the sheet open/scroll. `@tanstack/react-virtual`.
- **Server-side pre-resolution**: for huge sets, the client verifier (1 track/~1s) takes hours. Raise the weekly rescan's per-pass row budget or add an on-demand "resolve my pending tracks" server pass so links are ready before the user ever opens the app.
- **Dirty-row upserts**: the 500ms-debounced upsert still rewrites ALL rows each burst; for 10k tracks that's 20 chunked requests per save. Track dirty ids and upsert only changed rows.

### Structural (both surfaces)
6. **Unify extension ↔ PWA state** (L; S if scoped to JSON export/import) — extension crates/playlists/carts live in a private IndexedDB (`src/lib/db.ts`), invisible to the Supabase-backed PWA. Crate-dig on discogs.com, can't play it on the phone.
7. **One virtualized playlist component** (S/M) — the unvirtualized `.map` list now exists TWICE (`MobilePlaylistSheet`, extension `NowPlayingView`).
8. **Shared THEMES + SourceType constants** (S) — themes and types duplicated between PWA and extension; will drift. (SourceType half fixed 2026-07-17 — MobilePlaylistSheet now imports from SourceFilters; full consolidation into types/track.ts still open. The `'similar'` source is half-wired UI-side and looks intended as the bridge for extension similar-releases → playable tracks.)
9. **Scheduler tests** (M) — `useBackgroundVerifier` is now imported by BOTH surfaces; a timer regression hits two apps at once.
10. **CI gate** (S) — MUST use `npm run typecheck` (added 2026-07-15..17), NOT bare `tsc --noEmit`: root tsconfig has `files: []` and checks nothing (this hid 9 real errors including a panel crash until 2026-07-17).
11. **Cover-art write path lockdown** (S/M) — `release_cover_art` still world-writable by anon; route writes through `discogs-public`, then service-role-lock RLS.
12. **Code-splitting** (S/M) — 696 kB main bundle; consider both Vite entries (app + extension panel). Also still open: Bandcamp decide-or-strip; PWA offline shell; `SESSION_SECRET` dedicated env.

## Superseded: Suggestions v1 (2026-07-15)

Superseded by v2 above; kept for history.

### Features (DJ/collector lens)
1. **Rewire direct audio into MobilePlayer** — the yt-dlp/Invidious `<audio>` chain (edge fns already built) gives true background playback on iOS PWA + lock-screen control via **Media Session API** (artwork, prev/next). The single biggest listening-experience win; the removed `DirectAudioPlayer`/`useDirectAudio` in git history are a working reference implementation.
2. **Crate-digging filters** — filter/sort playlist by Discogs style/genre/label/year (data already cached per track). "Play only the 90s Chicago house I own" is the collector's dream query.
3. **Wantlist price awareness** — marketplace lowest-price on wantlist track cards (PRD §2 promises this; `discogs-api` proxy can fetch it).
4. **Cue preview mode** — long-press a playlist row to preview from ~60s in at lower volume without leaving the current track (classic record-store listening booth behavior). Needs the direct-audio path (#1) for a second concurrent stream.
5. **Bandcamp: decide** — either restore an embed player behind a Settings flag (data + provider fields still flow through `track_media_links`) or strip `bandcampEmbedSrc`/provider plumbing for tightness.

### Optimizations
6. **Code-splitting** — `React.lazy` the `/auth` + `/library` routes and `manualChunks` for react/supabase/shadcn: 696 kB → likely ~40% smaller initial load on phone radios.
7. **Virtualize the playlist** — big collections (2k+ tracks) render every row in `MobilePlaylistSheet`; `@tanstack/react-virtual` keeps the sheet at 60fps.
8. **Test the schedulers** — vitest fake-timer specs for `useBackgroundVerifier` (the leak fixed this pass was exactly the kind of bug a timer test catches) and `usePlayer` shuffle/sequential invariants.
9. **CI gate** — GitHub Action: `npm ci && npm test && npm run lint && npx tsc --noEmit && npm run build` (the lockfile drift fixed this pass would have been caught on day one).
10. **Cover-art write path** — move `release_cover_art` writes behind `discogs-public`, then service-role-lock its RLS (closes the last world-writable table).

## Completed: Deploy-time checklist (2026-07-17)

1. ✅ RLS migration `20260715000000_lock_down_youtube_videos.sql` applied remotely (found already synced on 2026-07-17)
2. ✅ `track-cache` v7, `track-media` v6, `youtube-rescan-weekly` v7 deployed (client was already live since 2026-07-15 — backward-compatible order held)
3. ✅ `run-migration` was never deployed remotely — nothing to delete (repo copy removed in Pass 1)
4. ⏳ Still open: set a dedicated `SESSION_SECRET` on edge functions (currently falls back to service-role key)
5. ✅ Live guard verification against prod: rescan w/o service key → 401; username-key track-cache upsert w/o session → 401; `csv-*` upsert+delete roundtrip → ok (test row cleaned up)


## 2026-12-22 | Recovery branch

Reconciled main and historical master references, archived the May plan, indexed Markdown and added technical acceptance criteria. Updated CI branch filters and changed Settings and player scrolling. Deployment and device results belong in the release record after verification.

PR #28 follow-up protects old rows when a list response or save fails, keeps the prior successful sync timestamp and reports partial results. The browser now shows the scheduled rescan instead of offering a service-only operation. No server credentials or database changes. Follow up on malformed upstream pages in discogs-api, which still defaults missing arrays to empty.

## 2026-12-22 | R2 mobile startup

PR #28 landed at 91f9552. Main CI passed 253 tests and Vercel served the merged production build. R2 applies the saved theme before React mounts and contains vertical overscroll. Tests cover legacy theme names, invalid input and blocked browser storage. Physical iOS checks remain open.

## 2026-12-22 | Desktop file decks

Added independent local audio playback, ±8% pitch, 20 ms nudges and volume routing. Blob URLs are limited to media in the CSP and released on replacement or disposal. Library streaming remains separate. Mock transport tests do not establish real audio quality.

## 2026-12-22 | Desktop mixer

Added High, Mid and Low controls per local file with independent channel volume. Split Cue sends a mono master left and a selectable post-EQ, pre-fader monitor right. Stereo is the default. The browser test measures both audio paths. Check release evidence in the pull request.

## 2026-12-22 | R2 cue interruption

Local Play during held Cue now keeps playback running through release, matching the library controls. Release temporary previews and held nudges on focus loss or hidden tabs. Browser coverage includes a simulated window blur, simultaneous local tracks and reachable controls in a 1024 by 460 workspace. Library tests use a fake player. Hardware, Safari and live provider playback remain open.

References: [document visibility](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) and [video-specific playback rates](https://developers.google.com/youtube/iframe_api_reference#Playback_rate). Keep continuous pitch restricted to local tracks.

## 2026-12-22 | Local deck replacement

Keep a paused local track and its cue, pitch and mixer routing while testing the replacement. Play, eject, another selection or teardown cancels a pending swap. Object URLs stay local and are released on cancellation. Browser tests use generated WAV data and a corrupt file. See [MDN canplay](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/canplay_event) for the playback readiness signal. A successful start cannot guarantee decoding of the entire file.

## 2026-12-23 | Local to library transitions

Keep the paused local deck until the provider reports CUED (5). A timer alone cannot confirm a stream. Abort on Play, split monitoring, a new selection, eject or timeout. A cued video may still fail later during playback. Continuous pitch stays local. Tests simulate the iframe and failed lookup separately from browser WAV playback.

Reference: [YouTube player events and playback rates](https://developers.google.com/youtube/iframe_api_reference).

### 2026-12-23 | Library cue identity

A CUED state number alone cannot identify a replacement. Match the current video's URL parameter to the requested ID before releasing local audio. Ignore late CUED during playback. Missing or malformed URLs leave the original file protected by the existing timeout. Parse in memory only, with no fetch or URL logging. Regression cases simulate successive library selections and late events. They cannot establish real provider playback or output isolation.

[YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference) documents getVideoUrl and per-video getAvailablePlaybackRates. Keep continuous pitch local. A suggested provider rate does not verify the resulting speed.

### 2026-12-23 | Local deck speed

Read back playbackRate after each change and warn on rejected or rounded settings. Simulate browser limits in the hook test. In headless Chrome measure the two pre-destination spectra with generated 220 and 330 Hz WAVs. Require 202.4 and 356.4 Hz within 4 Hz, then reset A to 220 Hz while B stays pitched and repeat the first pair. No microphone, network audio or hardware listening. Provider controls unchanged.

[HTML media playback and pitch preservation](https://html.spec.whatwg.org/multipage/media.html#dom-media-playbackrate)

### 2026-12-23 | Native playback resumption

Check the element's paused flag before allowing a local load, library switch or eject. Reconcile native play events and cancel pending replacements. Keep deck-initiated cue previews intact. Test a direct HTMLAudioElement.play() followed immediately by a file selection in headless Chrome and simulate delayed library CUED in the hook. No physical media keys, live provider or headphone hardware implied.

[HTML media playback algorithm](https://html.spec.whatwg.org/multipage/media.html#internal-play-steps)

### 2026-12-23 | Library speed readout

Replace the misleading 0.0% on streams with read-only player feedback. Check the video ID before reading getPlaybackRate and getAvailablePlaybackRates on cue, play and rate changes. Hover the speed column for reported options. No requested speed changes, extraction, persistence or new requests. Tests simulate iframe events. Verify rates with live supported uploads separately.

[YouTube IFrame API playback rates](https://developers.google.com/youtube/iframe_api_reference#Playback_rate)

### 2026-12-23 | Held nudge and split cue

Stop the pointer repeat timer on track identity or disabled state changes before paint. A decoded local replacement may go directly from ready to ready. Hold forward through a 440 to 550 Hz file swap and check that the replacement stays at zero for 350 ms while B plays. Measure both cue paths at half level, then A at quarter level with channel and master muted. Check the unselected path for leakage. These are browser graph tests only.

[React layout cleanup](https://react.dev/reference/react/useLayoutEffect) and [W3C channel merger](https://www.w3.org/TR/webaudio-1.0/#ChannelMergerNode)

### 2026-12-23 | R2 deck keyboard seeking

The click-only timeline now takes focus when a visible deck has a known duration. Arrow keys seek one second, Page Up/Down ten seconds, Home/End the boundaries. Use the existing transport and leave pitch, cue and nudge precision unchanged. The Chrome check sends synthetic key events against a paused 30-second WAV with B running and checks displayed times and bounds. Physical keyboards, screen readers and live iframe behavior still need verification.

[W3C slider keyboard guidance](https://www.w3.org/WAI/ARIA/apg/patterns/slider/)

### 2026-12-23 | R2 platter cancellation

A ready file can replace another without disabling the platter. Cancel the old gesture on track identity change, inactive workspace, blur or hidden document. Ignore a pointer that disappears before capture. Check a late release across replacement and after cancellation and blur, followed by a fresh quarter turn with deck B running. The Chrome harness uses real generated WAV playback and synthetic touch events with simulated pointer capture. Physical touch remains open.

[W3C pointer capture and cancellation](https://www.w3.org/TR/pointerevents3/#setting-pointer-capture)

### 2026-12-24 | R3 Windows command launcher

Main 2d10a03 reported 14 production dependency findings including one critical. PR #29 also locked cross-spawn 7.0.6. Targeted npm update cross-spawn --package-lock-only --ignore-scripts changed only its entry to 7.1.2 within the ranges used by foreground-child and ESLint. Compared generated lockfile byte for byte. This addresses Windows process invocation in tooling. No evidence of browser command execution is implied. The production dependency audit also lists React Router, so do not classify the entire report as build tooling. Check the release PR for post-update counts. No Windows device test, database operation or credential change.

GitHub advisories [batch files](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [quoting](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [command paths](https://github.com/advisories/GHSA-w3gc-668g-rf8f).

### 2026-12-24 | R3 development server

Vite 7.3.6 was configured for all interfaces. Raise the npm minimum and lock to 7.3.8, use localhost on port 8080 and check the effective host before starting the Chrome harness. Verify the actual listener is loopback. Other devices cannot reach the default development server. Use the separate preview for device tests. Localhost callback origins and Vercel routes stay unchanged. The generated lockfile preserves the cross-spawn patch and changes no other package. Verified the npm tarball SHA-512 against the lockfile. PR #29 remains separate.

[Advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) and [Vite host configuration](https://vite.dev/config/server-options#server-host)

### 2026-12-24 | R3 sync handoff

A single busy flag blocked auto-sync for a new empty library while the previous owner's request was pending. Scope browser progress, completion callbacks, rescan state and timestamps to the current login. Discard older status responses and unlock retry after rejection. Mock services and cache in tests. This does not cancel server work already submitted or verify live database isolation.

[React guidance on stale responses](https://react.dev/reference/react/useEffect#fetching-data-with-effects)

### 2026-12-24 | R3 partial release cleanup

The client previously stamped success after a failed source-specific cleanup. Require the edge response to acknowledge the requested number of release IDs and report success. This count represents IDs submitted, not database rows affected. On failure retain saved tracks, warn and skip stamp_sync. Never widen a source-specific operation. Mock tests cover unsupported actions, incomplete responses, successful movement and retry. No live writes. Separate server follow-up remains because stamp_sync does not check the update error.

[Fetch response handling](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch#checking_response_status)

## 2026-12-24 R3 sync timestamp confirmation

After #47, require the authenticated username's existing update to return one matching timestamp. Only the timestamp is selected. A failed confirmation returns a generic error. The client keeps saved tracks and offers manual retry. Tests use mock responses for missing, stale, failed and malformed acknowledgements. No live sync or database writes during verification.

[Supabase update](https://supabase.com/docs/reference/javascript/update) and [single row response](https://supabase.com/docs/reference/javascript/single)

## 2026-12-24 Desktop library cue protection

A held CUE requested playback before the iframe reported playing. Load and eject now share a guard covering the hold, pending Play and confirmed playback. Ignore late CUED during preview and clear pending intent on handled player errors. Simulated buffering tests cover release and Play latch. No provider speed changes. Live uploads and physical audio remain unverified.

[YouTube iframe player states](https://developers.google.com/youtube/iframe_api_reference#onStateChange)

## 2026-12-24 Local playback rate feedback

The slider read back speed only after an app adjustment. Listen for queued ratechange events on the active file and ignore stale events from retired files. Keep the manual control at ±8% and do not write back on native changes. Chrome regression changes A directly to +4%, checks the accessible value and both generated tones with B at +8%, then resets A. No provider or physical output claims.

[HTML media playback rates and queued events](https://html.spec.whatwg.org/multipage/media.html#dom-media-playbackrate)

## 2026-12-24 Native pause during local cue

Handle a file's pause event before its pending play promise can reject. Return an unlatched preview to cue immediately, preserve a latched position and ignore queued pauses after resume. Hook tests simulate delayed rejection and stale events. Chrome uses generated WAVs and calls pause on A during a held cue while B continues. Device interruptions require separate verification.

[HTML media pause steps](https://html.spec.whatwg.org/multipage/media.html#internal-pause-steps)

## 2026-12-25 R4 end-of-file cue recovery

A held preview previously cleared its hold at file end and left the playhead there. Return to the saved cue only for previews. Keep normal and latched playback at the end. Ignore stale end events after replay. Chrome seeks A near the end while B runs and measures the next press to the playing event using generated WAVs. This measures browser dispatch, not audible latency.

Local media supports manual continuous pitch in the tested range. Embedded YouTube playback exposes upload-specific rates and can adjust unsupported requests. Keep its controls limited to reported capabilities. Live upload rates remain unverified.

[HTML media end conditions](https://html.spec.whatwg.org/multipage/media.html#ended-playback) and [YouTube playback rates](https://developers.google.com/youtube/iframe_api_reference#Playback_rate)

## 2026-12-25 R4 keyboard nudges

Enter and Space previously used OS repeat and could nudge a replacement file. Use the pointer hold interval of 120 ms and ignore repeated keydowns. Stop on keyup, blur, hidden page, disable or track change. Support click-only activation separately. Test keyboard events with fake timers and generated audio in Chrome. Physical keyboards and assistive technology require separate checks.

[W3C button keys](https://www.w3.org/WAI/ARIA/apg/patterns/button/) and [UI Events repeat](https://www.w3.org/TR/uievents/#dom-keyboardevent-repeat)

## 2026-12-25 R4 unavailable split output

A local file loaded while Split Cue was active could advance silently if Web Audio setup failed. Block Play and CUE for that deck, keep fallback volume at zero and require fresh playback in stereo. Guard against a queued native resume during the switch. Chrome tests simulate a failed AudioContext on A while B plays. No physical output failure or cable isolation claims.

[Web Audio output channel capabilities](https://www.w3.org/TR/webaudio-1.0/#dom-audiodestinationnode-maxchannelcount)

## 2026-12-25 R4 blocked library playback

The iframe can report a browser refusal even for playVideo. The previous Play guard waited for a timeout and held CUE remained pending until release. Clear pending intent on a block from the current player, retain the upload and show a manual retry message. Ignore events from another player and already playing decks. The event has no request identifier, so it cannot identify individual attempts on the same iframe. Tests simulate refusal and manual recovery. Live upload behavior and available speeds remain unverified.

[YouTube IFrame API blocked playback](https://developers.google.com/youtube/iframe_api_reference#onAutoplayBlocked)

## 2026-12-25 R4 stereo and split output validation

At file setup, check both active and maximum destination channel counts before connecting a media element. A mono destination could otherwise combine master and headphones. Chrome checks a deliberately configured mono destination on A while B plays. Offline Web Audio checks left-only and right-only input, unchanged stereo separation, half-amplitude downmix into each selected bus and silence on the other bus. These checks cannot detect downstream OS mono settings, changes after setup or physical cable bleed.

[Web Audio destination](https://www.w3.org/TR/webaudio-1.0/#AudioDestinationNode) and [speaker downmix](https://www.w3.org/TR/webaudio-1.0/#down-mix)

## 2026-12-25 R4 local audio context interruptions

A running media element can lose output when its Web Audio context suspends. Pause only the affected transport, return a held preview to cue and require manual restart. Ignore initial suspension and detach the listener on disposal. Chrome exercises explicit context suspension with two generated WAVs, independent clocks and pitch after restart. This does not reproduce OS or physical device interruptions.

[Web Audio suspension](https://www.w3.org/TR/webaudio-1.0/#dom-audiocontext-suspend) and [browser interruption states](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/state)

## 2026-12-25 R4 fine cue placement

A 20 ms local nudge fell inside the shared 150 ms preview tolerance. Use 5 ms for local files so a tap in either direction can move the stored cue. Preserve the stream tolerance. Chrome checks both directions, preview return and B playback using generated WAVs. Wait for completed seeks and playable data before cue setup. Report media and context state on a repeated #57 timeout. The original intermittent timeout cause remains unconfirmed.

[HTML seeking algorithm](https://html.spec.whatwg.org/multipage/media.html#seeking)

## 2026-12-25 R4 confirmed library buffering

A four-second timer previously unlocked a pending Play even after the iframe reported buffering. Keep unanswered requests bounded, protect confirmed buffering and let Pause cancel it. Play can latch a buffering CUE without a second play request. Simulated provider tests cover ten seconds of buffering, replacement, eject, cancellation and playback. Live speeds and provider timing remain unverified.

[YouTube player states](https://developers.google.com/youtube/iframe_api_reference#onStateChange)


### 2026-12-26 | R4 local nudge verification

[Main CI after #59](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/51899279084) timed out once before cue placement and passed on retry. [HTML seeking](https://html.spec.whatwg.org/multipage/media.html#seeking) allows a later seek to supersede one in progress. Wait for the test reset separately, then exercise three rapid pairs with the same position tolerances and verify B advances. Report transport flags and position error on timeout. Cause unconfirmed. Generated WAVs in Chrome only. No change to app behavior or external data flow.


### 2026-12-26 | R4 library nudge cancellation

A second library nudge inside 120 ms could seek after a cue return or disrupt a new Play request. Cancel pending movement on Play, Pause, cue press/release and timeline jumps. Preserve batching for uninterrupted nudges. [YouTube seek behavior](https://developers.google.com/youtube/iframe_api_reference#seekTo) depends on player state and keyframes. Fake timers check command order only. No live timing or speed claim. No new network access, storage or permissions.


### 2026-12-26 | R4 protect library playback startup

Before PLAYING, a timeline seek or nudge took the paused seek path and sent pauseVideo during Play or CUE startup. Ignore movement during startup and disable platter, timeline and nudges on confirmed Play buffering. Keep intentional Pause and preview release. [YouTube seekTo](https://developers.google.com/youtube/iframe_api_reference#seekTo) behaves differently for paused versus cued videos. Simulated player tests cover both starts, buffering, resumed movement and cancellation. Live timing and rates remain unverified. No added external calls, permissions or storage.


### 2026-12-26 | R4 split cue after suspension

[Web Audio suspend](https://www.w3.org/TR/webaudio/#dom-audiocontext-suspend) freezes the audio clock. A gain fade scheduled during suspension starts on resume, briefly retaining the previous mix. Apply the final requested values at the frozen time, preserving smoothing while running. Chrome offline rendering checks 128 frames either side of resume in both master-to-cue and cue-to-master changes. This checks digital routing only. No external requests, permissions or storage added.


### 2026-12-26 | R4 split playback restart

[Web Audio destination](https://www.w3.org/TR/webaudio/#AudioDestinationNode) has a configurable channel count. File-load checks alone miss later changes. Recheck capacity and configured channels on split Play, CUE and native start. Chrome test suspends A, switches the destination to mono, checks restart refusal, restores stereo and checks right cue with left silent while B plays. This simulates configuration changes, without testing continuous device switching, OS downmix or a physical cable. No device enumeration, permissions or network changes.


### 2026-12-26 | R4 stereo loss while playing

PR #64 guarded restart. Recheck during split playback on [sinkchange](https://webaudio.github.io/web-audio-api/#eventdef-audiocontext-sinkchange), mixer updates and [media time updates](https://html.spec.whatwg.org/multipage/media.html#event-media-timeupdate). Pause the affected deck on reported mono output and require manual restart. Chrome changes the destination channel count with and without a synthetic event. Detection can lag and cannot observe downstream OS mixing. Physical switches and cable isolation remain unverified. No device IDs, permission requests or network changes.


### 2026-12-26 | R4 library-to-file replacement

Keep the library player until the candidate reports [canplay](https://html.spec.whatwg.org/multipage/media.html#event-media-canplay) with finite positive duration. Failed candidates release their blob URL. Play and CUE cancel pending replacement. Simulated library and media events cover decode failure, invalid duration, successful replacement and late callbacks. No file upload or new provider access. Initial readiness cannot guarantee later decoding.


### 2026-12-26 | R4 stalled file replacement

[HTML media loading](https://html.spec.whatwg.org/multipage/media.html#event-media-stalled) can stall before readiness. Use the stream replacement budget of 20 seconds for staged files. Cancel on local cue placement, clear the timer on every exit, revoke discarded URLs and ignore late callbacks. Fake clocks and simulated media cover local and library timeouts and retry. No new network or storage access. First loads are unchanged.


### 2026-12-27 | R4 cancel a library replacement on local CUE

PR #67 covered pending files. A delayed [YouTube CUED event](https://developers.google.com/youtube/iframe_api_reference#onStateChange) could still discard the local deck after setting a cue. Cancel the staged stream and its timer when pressing local CUE. Simulate a late confirmation, advance beyond timeout and request the same track again. Verify cue, position, pitch and local URL lifetime. No added network access, storage or permissions.


### 2026-12-27 | R4 local pitch correction fallback

[HTML media playback](https://html.spec.whatwg.org/multipage/media.html#dom-media-preservespitch) distinguishes playback rate from pitch correction. Check for a boolean property and confirm the disabled setting. If missing, ignored or rejected, label the control Speed and keep the file usable. Simulate these cases and test a rejected setter during Chrome WAV replacement alongside normal measured pitch. No new permissions, uploads or external calls. Safari and live provider rates remain unverified.


### 2026-12-27 | R4 partial provider speed data

[YouTube playback rate methods](https://developers.google.com/youtube/iframe_api_reference#getPlaybackRate) report applied speed and supported choices separately. Retain each valid reading after verifying the video ID. Show N/A when current speed is unknown and keep valid choices in the hint. Tests simulate partial failures, invalid entries and recovery. No rate requests, new network calls or storage. Live upload rates require separate verification.

### 2026-12-27 | R4 library startup

Cloud Chrome on d3d7dba showed Pause at 0:00 on Planet Rock. [YouTube player states](https://developers.google.com/youtube/iframe_api_reference#getPlayerState) distinguish buffering (3) from playing (1). Show Cancel during initial Play and confirmed buffering. Preserve live-load protection through buffering. On four seconds without acknowledgement request pause and offer manual retry. Simulate cancellation, timeout and late timer cleanup. No new provider calls outside the player API, data access or permissions. This does not establish audible playback.

### 2026-12-27 | R4 library transport readiness

On ff0d232 the demo accepted Play before iframe initialization with no response. [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference#onReady) separates player readiness from a cued video. Disable transport during loading, including shortcuts. Ignore late pause and end while loading. Keep the three-second fallback after a cue command for missing CUED, including same-upload retries. It cannot confirm a staged replacement. No automatic Play, new permissions, storage or backend changes. Tests simulate provider events. Live listening and physical routing remain open.

### 2026-12-27 | R4 library upload identity

Code review found that a missing CUED could enable transport after three seconds on the previous upload. Compare the [current YouTube URL](https://developers.google.com/youtube/iframe_api_reference#getVideoUrl) with the selected video ID. Pause a mismatched PLAYING event during loading. Offer manual Retry on an unverified timeout. A matching fallback still cannot confirm a staged replacement. Invalidate older fallback timers on re-cue. Simulations cover previous, malformed and unavailable readings and manual recovery. No URL is fetched, persisted or logged. Live listening remains open.

### 2026-12-27 | R4 cancelled playback and R5 baseline

A delayed PLAYING could undo cancellation after the seek guard expired. Reassert [pauseVideo](https://developers.google.com/youtube/iframe_api_reference#pauseVideo) until another deliberate Play or CUE preview. Simulate cancellation, release, timeout and blocked playback, including PAUSED before late PLAYING. Preserve CUE latch. No new permissions, data access, storage or playback retries.

| Check | Evidence before this change |
| --- | --- |
| Release | [PR 73](https://github.com/CarlosFranzetti/discogs-stream/pull/73), preview 8dbb012, production e8ad0b1 (rollback target for this change). Both returned 200 with expected titles on /, /?demo, /library and /links. |
| Chrome CI | Generated WAV files, two clocks, pitch and reset, mixer, filters, stereo, split levels and switching, interruption, short workspace and live-load checks passed. |
| Library | Cloud Chrome observed eight rates on Planet Rock and Cancel returning to Play. Clock stayed at 0:00. Actual listening remains unverified. |
| Hardware | Mac Safari and Chrome listening, physical L/R isolation, trackpad and iPhone keyboard and reorder checks outstanding. |
| Security | Prior audit reported six moderate and seven high production advisories. Credentials and migration remain owner actions in memorystate.md. |

### 2026-12-27 | R5 mixer verification

[PR 74](https://github.com/CarlosFranzetti/discogs-stream/pull/74) preview d8bea80 and production a077298 passed CI and four routes. Production dpl_ELnQP6xWL4yKehJvx2cw9MUdHJxb is the rollback target. [Main CI](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/52204923620) passed 345 tests. Keep the device matrix above open.

Previously the crossfader or master was already muted when testing channel mutes. Check each stereo channel at half and zero with both WAV files running and the crossfader centered. Check master scaling, double-click resets and post-EQ right cue while both channel faders and master are zero. Compare analyser peaks before the output destination per [Web Audio GainNode](https://www.w3.org/TR/webaudio/#GainNode). Chrome runs muted on loopback. No external media, device access, credentials or product code changes.

### 2026-12-28 | R5 workspace and playback

[PR 75](https://github.com/CarlosFranzetti/discogs-stream/pull/75) preview 91536b0 and production 45b33d5 passed four route checks. Rollback target 45b33d5, deployment dpl_FYBsiWTuSjang4Xfvgsa5YVWbEzY. [Main CI](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/52228136159) passed 345 tests and measured 2 ms to the playing event in muted Chrome, excluding hardware latency.

Expand three sampled controls to 29 in a 1024 by 460 CSS pixel workspace. Check bounds and [center hit targets](https://drafts.csswg.org/cssom-view/#dom-document-elementfrompoint) after scrolling. Simulate hiding and restoring the mounted view during held CUE and latched playback, checking both generated WAV clocks. No network, permission or application changes. Physical input, audible isolation, mobile hardware and live library playback remain unverified.

### 2026-12-28 | R5 mobile transport review

[PR 76](https://github.com/CarlosFranzetti/discogs-stream/pull/76) preview ba41802 and production 2d48b98 passed four routes. Rollback 2d48b98, dpl_8H9qpMgtkhydqcXCsnSs7SuEH3x1. [Main CI](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/52252260105) passed 345 tests and generated WAV playback in muted Chrome.

M4 reproduction from source: hold Fast forward during direct playback. The old handler read the iframe position. Route relative steps to the [active media clock](https://html.spec.whatwg.org/multipage/media.html#dom-media-currenttime) within finite duration. Stop scanning on source changes, blur, hidden document or [capture loss](https://www.w3.org/TR/pointerevents3/#the-lostpointercapture-event). Test with simulated events and a fake clock. No source discovery, network requests, permissions or storage changes. Actual direct streaming and iPhone touch remain open.

### 2026-12-28 | R5 mobile seek review

[PR #77](https://github.com/CarlosFranzetti/discogs-stream/pull/77) passed 351 tests and muted Chrome checks. Preview 766a478 and production 3c219fa served all four smoke routes.

M5 removes separate mouse and touch handlers because browsers can send [compatibility mouse events](https://www.w3.org/TR/pointerevents3/#compatibility-mapping-with-mouse-events) after touch release. Limit touch-none to the waveform. Capture one primary pointer and commit only on matching release. Simulate cancellation, capture loss, blur, track replacement and unmount. No new network, storage or provider access. Confirm tap count and scrolling outside the waveform on iPhone. Release results belong in the PR.

### 2026-12-28 | M6 single-player startup

[PR #78](https://github.com/CarlosFranzetti/discogs-stream/pull/78) passed 355 tests and muted Chrome. Preview 8f6efb4 and production e36b897 served all four routes.

Remove the hidden title preload. Use the artwork space for a linked video, preserving vinyl for unresolved and direct sources. Follow [YouTube size and visibility guidance](https://developers.google.com/youtube/terms/required-minimum-functionality) with a 200px minimum on both axes and a 51% visibility threshold for new embeds. Preserve the same player across scrolling. No new provider, storage, data permissions or credentials. Chrome fixture uses an inert child in a clipped container. It cannot prove live startup, modal occlusion, replay after pause, direct handoff or physical device behavior. Check those separately. See release PR for results.

### 2026-12-28 | M3 short-screen transport

[PR #79](https://github.com/CarlosFranzetti/discogs-stream/pull/79) passed 355 tests and muted Chrome checks. Preview 8ff1ce4 and production 9ad51d7 served four routes.

Increase transport buttons from 20 to 28px minimums to the project target of 40px. See [W3C target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Give the volume track a 40px hit area and name its slider. Handle zero-detail activation for keyboard and assistive input without repeating the pointer step. Simulate input and measure eight buttons plus volume in Chrome containers 296, 343 and 396px wide by 96px high. No new data, storage, provider or permission access. Physical touch remains open. The startup visibility gate does not guard all resume calls in usePlayer and YouTubePlayer. Review separately. Release evidence in PR.

### 2026-12-28 | R5 single-player resume

[PR #80](https://github.com/CarlosFranzetti/discogs-stream/pull/80) passed 357 tests, 27 mobile target measurements and muted Chrome checks. Preview 196e308 and production ec3f289 served four routes.

[YouTube scripted playback](https://developers.google.com/youtube/terms/required-minimum-functionality) requires more than half visibility for automatic starts. Reuse the 51% viewport signal across transport, seek resume, ready and retry calls. Coalesce blocked starts per player, clear on pause, cue paused changes and stop retrying a hidden code 5 error. Keep the same embed during scroll. Weak references only, no new network endpoints or persisted state. Test with a simulated provider and Chrome clipping. Modal overlap, live playback, device interruptions and physical output are separate checks. Release results in PR.

### 2026-12-28 | R5 dialog visibility and M3 controls

[PR #81](https://github.com/CarlosFranzetti/discogs-stream/pull/81) passed 360 tests and muted Chrome checks. Preview 4c87f76 and production a1a6231 served four routes.

Include Settings, reload confirmation and the phone playlist sheet in the single-player start guard. Observe body-level dialog portals through exit. Preserve the current instance. See [YouTube scripted playback and overlays](https://developers.google.com/youtube/terms/required-minimum-functionality). This guard only addresses new starts, not all possible visual obstruction. Test the Settings portal in Chrome with simulated playback. Increase Settings and CSV clear hit areas toward the project’s 40px target ([W3C guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)). No changes to clear callbacks, provider access, storage or permissions. Physical touch and live playback remain open. Release evidence in PR.

### 2026-12-28 | M7 web installation metadata

[PR #82](https://github.com/CarlosFranzetti/discogs-stream/pull/82) passed 360 tests and muted Chrome checks. Preview 8917a80 and production 57a3902 served four routes.

The web page linked the extension manifest. Follow [Chrome installation criteria](https://web.dev/articles/install-criteria) with a separate site.webmanifest and two same-origin vinyl PNGs. Launch at the library entry point without forcing demo mode or retaining query parameters. Preserve the extension manifest and permissions. No service worker, cache, network origin or database changes. Chrome checks the web link, metadata and decoded image dimensions. Physical installation, installed launch and demo reload remain separate checks. Release evidence in PR.

### 2026-12-29 | R2 demo reload and R3 cache isolation

[PR #83](https://github.com/CarlosFranzetti/discogs-stream/pull/83) passed 360 tests and Chrome icon decoding. Preview 34777d9 and production f1c4196 served four routes, the web manifest and both icons.

Starting with demo collection rows, refreshing the wantlist kept demo rows because their source differed. The local writer skipped only all-demo arrays. Drop demo rows on successful partial refresh and filter both legacy arrays on read. Preserve owner keys, expiry and real track order. Use a [React updater](https://react.dev/learn/queueing-a-series-of-state-updates) for demo links so queued CSV and cache restoration wins. Check [Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html) with synthetic data in a disposable Chrome profile. No cloud writes, credential changes or new permissions in these checks. Authenticated end-to-end reload remains unverified. Release evidence in PR.

### 2026-12-29 | R2 playlist order and Decks handoff

[PR #84](https://github.com/CarlosFranzetti/discogs-stream/pull/84) passed 366 tests and muted Chrome checks. Preview 2c2df7e and production a3ab766 served four routes.

An ordered playlist mounted shuffled. Six selection and skip paths also queued uncancellable 100ms starts that survived pause on entering Decks. Initialize in playlist order and [cancel](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html) the shared delayed start on pause, replacement, context switch, empty input or unmount. Test fake timers plus Chrome with the real hook and simulated provider. No new permissions, network, persistence or provider controls. Verify physical switching separately.

R3 review of [main audit](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/52476788743) still shows 6 moderate and 7 high production findings, including React Router and PostCSS. Review dependency changes separately from playback. Leave the 52-update Dependabot PR untouched. Release evidence in PR.

### 2026-12-29 | R3 dependency review

[PR #85](https://github.com/CarlosFranzetti/discogs-stream/pull/85) passed 374 tests and muted Chrome checks. Preview c4ba411 and production f70bf21 served four routes. [Baseline audit](https://github.com/CarlosFranzetti/discogs-stream/actions/runs/52504627424) reported 7 high and 6 moderate production findings.

Use four npm registry records from Dependabot commit 9fb06c4, within existing ranges. Update [PostCSS](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp) to 8.5.35, [nanoid](https://github.com/advisories/GHSA-28wg-ghj8-5hjv) to 3.3.20, [source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) to 1.3.0 and [baseline-browser-mapping](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) to 2.11.46. Check registry URLs, SHA-512 metadata, dependency ranges and install scripts. No new packages, origins, permissions or application code. Keep PR #45 separate. Its proposed React Router 6.30.6 remains in the [affected range](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6). Audit counts describe dependencies, not confirmed exposure in the deployed browser. See release PR for post-update audit and tests.

### 2026-12-29 R5 local cue recovery

A local file can advance while [AudioContext.resume()](https://www.w3.org/TR/webaudio-1.0/#dom-audiocontext-resume) is pending. If startup rejects before native pause, return a held preview to cue. When Play has committed the preview, preserve the advanced position. Ignore obsolete attempts and completed playback. Simulated tests reject the combined start via the media promise after advancing from 12 to 13 seconds, then dispatch pause, release cue and retry. Physical interruption and audible routing remain open. No new file access, network calls, providers or permissions. PR #87 remains separate and retains the affected ws and selector parser versions.

### 2026-12-29 R5 library cue completion

Return a held library preview to its cue on ENDED. Cancel queued nudges and suppress late PLAYING until the next intentional start. A preview committed with Play ends normally. The [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference#seekTo) can start playback on seek from ENDED and may land on an earlier keyframe. Use the existing seek then pause path. Simulated provider events cover both outcomes. Actual seek accuracy and audible output remain unverified. No new origins, credentials, storage, media extraction or rate changes.

### 2026-12-29 R5 paused library transport

The [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference#seekTo) can start playback when seeking from CUED. The former one-second guard only hid PLAYING and expired on PAUSED. Use the existing stop guard to issue pause again until deliberate Play or a fresh cue preview. Simulate immediate PLAYING and another 1.5 seconds after PAUSED for a timeline jump, nudge and return to cue. Check intentional restart and live-load protection. No new permissions, requests to application servers, storage or rate changes. Actual iframe timing and audible leakage remain unverified.

### 2026-12-29 R5 source handoff

A PLAYING event before CUED could leave an invisible stream marked live and block its ejection while the file remained selected. [YouTube cueVideoById](https://developers.google.com/youtube/iframe_api_reference#cueVideoById) prepares a source for later playback. Keep the existing pause guard active during staging and after eject. Simulate an unexpected start, local Play with late provider callbacks and intentional library Play after confirmation. No changes to data access, media origins, provider speeds or mixer routing. Actual provider timing and physical isolation remain unverified.

### 2026-12-29 R5 split cue restart

The destination may change between pressing Play and completion of [AudioContext.resume](https://www.w3.org/TR/webaudio-1.0/#dom-audiocontext-resume). Recheck stereo availability for the current playback attempt before waiting for a media time update. In muted Chrome, simulate a mono destination as the real context resumes, check A pauses before the next media event and B stays active, then manually restart with stereo restored. No new permissions, device discovery, provider calls or routing defaults. This does not measure physical switching or guarantee silence during hardware transitions.

### 2026-12-30 R5 local duration corrections

The [HTML media standard](https://html.spec.whatwg.org/multipage/media.html#event-media-durationchange) allows browsers to revise a duration estimate after metadata loads. Refresh the active timeline without seeking or pausing. Keep valid cues and reset cues at or beyond the new end to zero. Ignore invalid durations and stale file events. Tests simulate longer and shorter estimates, invalid nudge bounds and replacement. No new file access, storage, permissions or provider calls. Browser WAV checks use fixed lengths. Real variable bitrate files and physical listening remain unverified.
