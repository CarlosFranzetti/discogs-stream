---
paths:
  - "src/components/playlist/**"
  - "src/components/MobilePlaylistSheet.tsx"
  - "src/hooks/useUserPlaylists.ts"
  - "src/hooks/useUserPlaylists.test.ts"
  - "src/lib/facets.ts"
  - "src/lib/facets.test.ts"
---

# Playlist panel

Loaded when working on the queue, search and filters, user playlists or the playlist editor. The same `PlaylistPanel` is shown in the phone sheet and docked in the desktop workspace, so check both.

**Playlist Search & Crate-Digging Filters** (`PlaylistPanel`, shown in `MobilePlaylistSheet` or docked on desktop):
- Search bar at the top of the playlist panel filters by title or artist in real time
- Filters are "one rail, one picker". `FacetRail` is a single horizontally scrolling, never-wrapping row of chips: Sort, then each facet (genre / label / decade / country) that has two or more values in the queue or a selection, and, when the source switch is not shown, the Collection / Wantlist toggles. Applied filters show as removable chips in a second row, with "Clear all" and a "Save N as playlist" chip. There is no separate style facet. `genre` is the release's first Discogs genre, else its first style (splitting styles out is open, `FUTURE.md` I9). Facet values match case-insensitively with surrounding space ignored, and the picker toggles by that folded key (it un-ticks a value stored in another spelling); a Discogs " (2)" suffix is kept, so "Fire (2)" and "Fire (3)" stay different labels
- Tapping a facet chip opens `FacetPicker`, which replaces the panel body (no second sheet): draft selection, search field when a facet has more than 8 values, no cap on values (at most 50 listed without a search), and an apply button stating the result count. Counts are disjunctive (computed over tracks matching the search and every OTHER facet), so values that would return nothing are not offered; row order is fixed while the picker is open. Sort is a chip that opens the same picker (Queue order, Artist, Title, Genre, Year, Label). OR within a facet, AND across facets; header shows "X of Y tracks" + filtered runtime
- All matching logic is in the pure module `src/lib/facets.ts` (`filterTracks`, `facetOptions`, `matchesSearch`, `matchesFacets`, `formatRuntime`, ...); the panel, the facet picker and the add-tracks picker all use it
- Source switch: when the library has both Collection and Wantlist tracks and no playlist is playing, a full-width three-way switch at the top of the queue (All / Collection / Wantlist, each with its track count) replaces the two chips at the end of the rail. Counts come from the library, so a switched-off source still shows its size. Panel prop `onSetSources`, falling back to `onToggleSource`
- `PlaylistPanel` is memoised, so every prop passed to it must be stable (`useAuth` callbacks are stable for this reason: an unstable `signOut` once caused 212 panel renders per 10 s of playback with two views, against 12 with a stable one)
- All filtering (search + facets) is display-only; the real playlist indices are preserved for correct `onSelectTrack` calls

**Virtualized Playlist** (`PlaylistPanel`):
- Rows are virtualized with `@tanstack/react-virtual` over a plain overflow container (not Radix ScrollArea), so only visible rows mount (1800 tracks mount about 22 rows)
- The scroll element is held in state via a callback ref, not a `useRef`: the Sheet content mounts through a portal after the parent's layout effect, and a plain ref made the virtualizer see `null` and render zero rows
- Search spans title/artist/album/label/year, multi-term (all terms must match), 150ms debounce

**User Playlists** (`useUserPlaylists`):
- localStorage-backed (`discogs_stream_user_playlists_v1`), stores track ids, not copies, so playlists never go stale against library metadata; ids that no longer resolve are skipped at read time, not pruned (the editor says how many tracks are not in the library and offers "Remove missing", with Undo that keeps a reorder made since; while the library is loading, expanding or syncing it shows "The library is still loading." instead, from the `libraryLoading` prop passed `MobilePlayer` to `PlaylistPanel` to `PlaylistEditor`). A small per-entry snapshot so changed ids could be re-matched is not built (`FUTURE.md` I7)
- Storage safety: an unparseable blob (also one that becomes unreadable mid-session or arrives through the `storage` event) is copied aside, once per distinct content, and never read as "every playlist was deleted elsewhere"; it is backed up under `discogs_stream_user_playlists_v1_corrupt_<timestamp>` and never overwritten; two tabs converge through the `storage` event; a failed write sets `storageError`, which the panel shows as a notice
- The shape (id / name / trackIds / timestamps) matches a future `user_playlists` table
- Playing a playlist narrows `filteredTracks` in `MobilePlayer` instead of calling `setPlaylist`: `usePlayer` re-merges its input tracks on every library update and would clobber a hand-set list. Deleting the active playlist falls back to the full library. While a playlist is active it is played in its own order (`orderedContextKey`, see Player State)
- Playlists resolve against the whole library (`libraryTracks` prop = `verifiedTracks`), not the queue, because while a playlist plays the queue is that playlist
- Tapping a playlist in the Playlists tab opens `PlaylistEditor` (the row's play button still plays immediately). Listen mode: tap to play from a track, running set length per row, "Play in order" / "Shuffle". Edit mode: rename field, remove control, row-number chip opening "Move to position…", handle-only drag reorder (`touch-action: none` on the handle only; auto-scroll near edges; arrow keys on the handle), "Add tracks from library" (`AddTracksPicker`), delete
- Undo (6 s) for remove, move, remove-missing and delete reverses that one edit (not the whole list) and is an in-panel notice bar, not a toast: a toast outside a modal Radix sheet cannot be tapped and would dismiss the sheet. Delete does not use `confirm()`
- Hook API beyond create/rename/delete: `moveItem` (exported helper), `moveTrack`, `moveTrackById` (id-based, safe against unresolved ids), `setPlaylistTracks` (used by Undo), `restorePlaylist` (Undo for delete)
- The Queue tab has no per-row remove; its "Playing <name>" banner has Edit (opens the editor) and Library (back to the full library)

**Dimmed Track UX** (`MobilePlaylistSheet`):
- `working` tracks: full opacity, click to play
- `pending` tracks (no YouTube ID yet): `opacity-75`, will resolve soon
- `non_working` tracks: `opacity-50`, click once to trigger silent background retry + show spinner badge on cover art; click again to play if resolved
- `retryingId` local state + `retriedOnce` ref per component tracks retry lifecycle
- No status text overlaid on cover art — small icon badge only (⊘ for non_working, spinner for retrying)
