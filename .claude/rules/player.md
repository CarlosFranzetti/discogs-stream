---
paths:
  - "src/hooks/usePlayer.ts"
  - "src/hooks/usePlayer.test.ts"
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
- Keeping the current track: when the playlist array changes, the current index is re-anchored to the same track id during render (React's "adjust state when a value changes" pattern, keyed on the previous playlist array), not in an effect. An effect-based version never worked because an earlier effect overwrote the remembered id in the same commit. Consequences: toggling shuffle, newly resolved tracks, dislikes, and playlist reorder/remove all keep playback on the right track (if the current track is removed, the next one slides in)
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
- Priority queue: (1) current track, (2) next 3 upcoming tracks, (3) all pending tracks, (4) `non_working` tracks (retry at lower priority so transient failures self-heal)
- The `isQuotaExceeded` flag is NOT a guard for calling the edge function — it is used only for the status banner. The `youtube-search` edge function handles quota internally and still runs the quota-free tiers (scrape → Invidious → Piped) even after YouTube API quota is exceeded
- Exposes `triggerImmediate()` to force an immediate resolution cycle (called after CSV import)
- Post-processing delay: 500ms (down from 2000ms; slow searches self-throttle via their own timeouts)

**Media Provider Selection**: Tracks can carry both `youtubeId` and `bandcampEmbedSrc` (from saved `track_media_links` mappings), but only YouTube playback is wired into the live UI — `bandcampEmbedSrc` is currently data-only (the Bandcamp embed component was removed as dead code).

**YouTube Player Integration**: The app loads the YouTube IFrame API script dynamically and waits for the global `YT` object. Player instances are managed via refs to avoid recreation on re-renders.

**Caching Strategy**: `useTrackMediaResolver` caches at the release level (not track level) because Discogs release data and Supabase media mappings are stored per-release. This reduces API calls when playing multiple tracks from the same album. `useTrackCache` persists at the individual track level to the `discogs_track_cache` table.

**3-Second Auto-Skip**: When a track starts playing with no YouTube ID, a 3-second timeout fires `skipNext()` and marks the track `non_working`. The background verifier retries it later.

**Start Listening Sync**: When the user taps Start Listening, if `currentVideoId` is already preloaded for a track other than `playlist[currentIndex]`, the player syncs `currentIndex` to the preloaded track before showing the player view. This prevents displaying the wrong track name.

**isUsingMockData**: Initialized as `!initialTracks || initialTracks.length === 0` so mock tracks only appear when there is genuinely no real data. On return visits with CSV data in localStorage, mock tracks never load.

**Keyboard Shortcuts** (`useKeyboardShortcuts`): Space = play/pause, ←/→ = prev/next track, ↑/↓ = next/prev release, +/− = volume, M = mute, P = playlist, S = shuffle, O = options. Listeners ignore keypresses when focus is on input/textarea elements.
