---
paths:
  - "src/hooks/usePlayer.ts"
  - "src/hooks/usePlayer.test.ts"
  - "src/hooks/useBackgroundVerifier.test.ts"
  - "src/hooks/useYouTubeSearch.test.ts"
  - "src/components/YouTubePlayer.test.tsx"
  - "src/components/MobileSeekControls.test.tsx"
  - "src/components/MobilePlayer.tsx"
  - "src/components/YouTubePlayer.tsx"
  - "src/components/DirectAudioPlayer.tsx"
  - "src/components/MobileTransportControls.tsx"
  - "src/components/MobileTimeline.tsx"
  - "src/components/MobileAlbumCover.tsx"
  - "src/components/MobileTitleScreen.tsx"
  - "src/hooks/{useDirectAudio,useBackgroundVerifier,useTrackMediaResolver,useYouTubeSearch,useMediaSession,usePitch,useAudioController,useKeyboardShortcuts}.ts"
---

# Player and playback

Loaded when working on the single player, what decides which track plays, or media resolution. First rule: never interrupt the music. Anything that can remount a player, change the current track by accident or restart playback needs a test and a browser check.

**Player State** (`usePlayer`):
- Manages YouTube player instance via `playerRef`
- Filters out disliked tracks dynamically
- `isShuffle` (default: `true`): when OFF, playlist is sorted by artist → album → year → track position (`sortSequential`); when ON, playlist is shuffled
- The initial playlist is shuffled, so playback starts on a different random track every app load
- Toggling shuffle OFF restores the sorted sequential order; toggling ON randomizes from the current state
- Ordered context: third argument `options.orderedContextKey` (the active user playlist id, or null). While non-null, "shuffle off" means the given order instead of `sortSequential`; entering a playlist starts at its first track with shuffle off; leaving restores the listener's shuffle setting and keeps the playing track. `playFromContext({ shuffle?, startTrackId? })` restarts the current context and `requestContextStart(key, start)` queues how the next context switch starts (`MobilePlayer.handlePlayPlaylist` uses both)
- Keeping the current track: when the playlist array changes, the current index is re-anchored to the same track id during render (React's "adjust state when a value changes" pattern, keyed on the previous playlist array), not in an effect. An effect-based version never worked because an earlier effect overwrote the remembered id in the same commit. Consequences: toggling shuffle, newly resolved tracks, dislikes, and playlist reorder/remove all keep playback on the right track. The PLAYING track, or one PAUSED part-way through (current time above 0), stays in the queue when the library replaces or hides its id (release expanded into tracks, source switched off, sync) until playback moves on; the next one slides in only when the current track is not playing, was disliked (a dislike still removes it), or is inside a user playlist and was removed from it
- Seeking keeps the transport state (paused stays paused, including a pause right after a seek). The seek-settle window and a timeline drag do not carry over to the next track, and the time tick ignores a position the iframe cannot report yet. Forward steps clamp only to the length the player reports. Held scan steps add up; a 600 ms settle window trusts the seek target while the iframe still reports the old position. `skipNext` / `skipPrev` / `selectTrack` have stable identities and read the queue length from a ref. `sortSequential` uses shared collators
- Skipping (next/prev/release-jump/select) always autoplays; MobilePlayer enforces it with a ~3s retry loop that survives engine remounts (direct-audio → iframe)
- Appends new verified tracks (with resolved media) to existing playlist without disrupting playback
- Uses interval-based time updates for progress tracking

**Media Resolution Strategy** (`useTrackMediaResolver`):
- Caches both Discogs release data and Supabase media mappings at the release level
- Uses deduplication to prevent duplicate API calls for same release
- Implements scoring algorithm to match YouTube videos to specific tracks by title/artist similarity
- Supports preferring different YouTube IDs when refreshing (to find alternative sources)

**Background Verification** (`useBackgroundVerifier`):
- Automatically resolves media for tracks in background without blocking playback
- Priority queue: (1) current track (only while it has no video; otherwise the player owns it), (2) next 3 upcoming tracks, (3) all pending tracks, (4) `non_working` tracks. Retries are bounded: at most 3 attempts per track per session, with 1 / 5 / 20 minute backoff (no endless retry); a forced refresh happens only on a retry after a `none`
- A search that could not be reached waits longer each time (1 / 5 / 20 min) but does not use up a track's three tries; only `none` answers count. It reports patches through `patchTrack`, never writes `non_working` or an empty id over a linked track, and leaves status alone when the search errors (`error` is not a verdict). Its timers live for the whole mount and read everything through refs. Test: `useBackgroundVerifier.test.ts`
- The `isQuotaExceeded` flag is NOT a guard for calling the edge function — it is used only for the status banner. The `youtube-search` edge function handles quota internally and still runs the quota-free tiers (scrape → Invidious → Piped) even after YouTube API quota is exceeded
- Exposes `triggerImmediate()` to force an immediate resolution cycle (called after CSV import)
- Post-processing delay 500 ms (`POST_PROCESS_MS`) between tracks and a 3 s poll (`POLL_MS`); slow searches self-throttle via their own timeouts. Making it faster needs batched track patches first (`FUTURE.md` I2)

**Media Provider Selection**: Tracks can carry both `youtubeId` and `bandcampEmbedSrc` (from saved `track_media_links` mappings), but only YouTube playback is wired into the live UI — `bandcampEmbedSrc` is currently data-only (the Bandcamp embed component was removed as dead code).

**YouTube Player Integration** (`YouTubePlayer`): The shared `loadYouTubeApi()` (`src/lib/youtubeApi.ts`) loads the IFrame API script, rejects on a script error or after 10 s, and can be retried. Player instances are managed via refs to avoid recreation on re-renders. An empty video id STOPS the loaded video (the wrapper owns this; `MobilePlayer` does not call `stopVideo` itself) and the same id asked for again is loaded afresh. The component calls the latest callbacks through a ref (they used to be frozen at mount, so errors and "track ended" ran against the first track) and loads a video id that arrives before the iframe is ready. Test: `YouTubePlayer.test.tsx`

**Finding a track's video** (`MobilePlayer`, `useYouTubeSearch`): the resolve effect is keyed on the track id plus a manual retry counter, so a lookup in flight is not cancelled when the track object is patched. `searchForVideoDetailed` returns `found | none | error`; only `none` marks a track `non_working`. Prefetch never marks `non_working`. A video linked meanwhile by the verifier is never swapped out. `handlePlayerError`: ignored when the track has no video or the error belongs to another video; error 5 reloads the same video once (allowed again once the track has played) and never marks the track dead; after the awaited re-search nothing is done to a different track that is now playing. Moving to a track with no id passes an empty id to `YouTubePlayer`, which stops the previous audio so it does not run on under the new title. Lock-screen and media-key Play retries a stalled track like the on-screen button

**Caching Strategy**: `useTrackMediaResolver` caches at the release level (not track level) because Discogs release data and Supabase media mappings are stored per-release. This reduces API calls when playing multiple tracks from the same album. `useTrackCache` persists at the individual track level to the `discogs_track_cache` table.

**Bounded auto-skip**: When a track starts playing with no YouTube ID, a 3-second timeout (or a finished lookup) triggers an automatic skip, but only a search that answered `none` marks the track `non_working`. Skips in a row are counted: 3 when the search cannot be reached, 12 when tracks really have no video; then playback pauses with a message (toast `auto-skip-stopped`) and pressing play retries. Any track that plays resets the counts. The stop is repeated after 200 ms so the transport shows paused. The background verifier retries `non_working` tracks later within its bounds

**Start Listening Sync**: When the user taps Start Listening, if `currentVideoId` is already preloaded for a track other than `playlist[currentIndex]`, the player syncs `currentIndex` to the preloaded track before showing the player view. This prevents displaying the wrong track name.

**isUsingMockData**: Initialized as `!initialTracks || initialTracks.length === 0` so mock tracks only appear when there is genuinely no real data. On return visits with CSV data in localStorage, mock tracks never load.

**Keyboard Shortcuts** (`useKeyboardShortcuts`): Space = play/pause, ←/→ = prev/next track, ↑/↓ = next/prev release, +/− = volume, M = mute, P = playlist, S = shuffle, O = options. One keydown listener is registered once and calls the latest handlers through a ref. Listeners ignore keypresses when focus is on input/textarea elements. While Decks are active the single player's transport keys are off. These shortcuts use `e.key`; the deck hotkeys use physical keys (see `desktop-decks.md`)
