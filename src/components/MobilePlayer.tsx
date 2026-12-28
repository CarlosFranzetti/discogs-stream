import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlayer, type ContextStart } from '@/hooks/usePlayer';
import { useDiscogsAuth } from '@/hooks/useDiscogsAuth';
import { useDiscogsData } from '@/hooks/useDiscogsData';
import { useYouTubeSearch } from '@/hooks/useYouTubeSearch';
import { useAuth } from '@/hooks/useAuth';
import { useTrackPreferences } from '@/hooks/useTrackPreferences';
import { useCSVCollection } from '@/hooks/useCSVCollection';
import { YouTubePlayer } from './YouTubePlayer';
import { DirectAudioPlayer, DirectAudioPlayerRef } from './DirectAudioPlayer';
import { PitchSlider } from './panel/PitchSlider';
import { useDirectAudio } from '@/hooks/useDirectAudio';
import { useMediaSession } from '@/hooks/useMediaSession';
import { usePitch } from '@/hooks/usePitch';
import { MobileAlbumCover } from './MobileAlbumCover';
import { MobileTrackInfo } from './MobileTrackInfo';
import { MobileTimeline } from './MobileTimeline';
import { skipDirect } from './directSkip';
import { MobileTransportControls } from './MobileTransportControls';
import { MobilePlaylistSheet } from './MobilePlaylistSheet';
import { DesktopWorkspace, type WorkspaceMode } from './desktop/DesktopWorkspace';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { MobileTitleScreen } from './MobileTitleScreen';
import { Track } from '@/types/track';
import { clearDiscogsCache, readDiscogsCache, writeDiscogsCache } from '@/data/discogsCache';
import { Loader2, Disc3, Menu } from 'lucide-react';
import { SourceType } from './SourceFilters';
import { QuotaBanner } from './QuotaBanner';
import { toast } from 'sonner';
import { useSettings } from '@/hooks/useSettings';
import { useUserPlaylists } from '@/hooks/useUserPlaylists';
import { DEMO_TRACKS, isDemoTrack } from '@/data/demoCrate';
import { SettingsDialog } from '@/components/SettingsDialog';
import { useTrackMediaResolver } from '@/hooks/useTrackMediaResolver';
import { useBackgroundVerifier } from '@/hooks/useBackgroundVerifier';
import { useCoverArtScraper } from '@/hooks/useCoverArtScraper';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useAudioController } from '@/hooks/useAudioController';
import {
  resolveOwnerKey, trackCacheSignature, useTrackCache, type TrackCacheRow,
} from '@/hooks/useTrackCache';
import { useCsvTrackExpander } from '@/hooks/useCsvTrackExpander';
import { useDiscogsSync } from '@/hooks/useDiscogsSync';

/** A cloud cache row as the track the app works with. */
function rowToTrack(row: TrackCacheRow): Track {
  return {
    id: row.track_id,
    title: row.title,
    artist: row.artist,
    album: row.album || row.title,
    year: row.year || 0,
    genre: row.genre || 'Unknown',
    label: row.label || 'Unknown',
    duration: row.duration && row.duration > 0 ? row.duration : 240,
    coverUrl: row.cover1 || '/placeholder.svg',
    coverUrls: [row.cover1, row.cover2, row.cover3, row.cover4].filter(Boolean) as string[],
    youtubeId: row.youtube1 || '',
    youtubeCandidates: [row.youtube1, row.youtube2].filter(Boolean) as string[],
    discogsReleaseId: row.release_id || undefined,
    discogsTrackPosition: row.track_position || undefined,
    country: row.country || undefined,
    workingStatus: row.working_status,
    source: row.source,
  };
}

const releaseKey = (source: string, releaseId: number | string) => `${source}-${releaseId}`;

/** Rows worth showing: a release's placeholder row is dropped once its per-track rows exist. */
function usableRows(rows: TrackCacheRow[]): TrackCacheRow[] {
  const expanded = new Set<string>();
  for (const r of rows) {
    if (r.track_position && r.release_id) expanded.add(releaseKey(r.source, r.release_id));
  }
  return rows.filter((r) => {
    if (r.track_position) return true;
    if (!r.release_id) return true;
    return !expanded.has(releaseKey(r.source, r.release_id));
  });
}

const sameValue = (a: unknown, b: unknown) =>
  a === b ||
  (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));

/**
 * Applies a patch to one track. Returns the SAME array when the track is not
 * in it or the patch changes nothing, so a no-op patch causes no re-render,
 * no playlist rebuild and no cloud save.
 */
function patchTrackInList(list: Track[], trackId: string, patch: Partial<Track>): Track[] {
  const index = list.findIndex((t) => t.id === trackId);
  if (index === -1) return list;
  const track = list[index];
  const changes = (Object.keys(patch) as (keyof Track)[]).some((key) => !sameValue(track[key], patch[key]));
  if (!changes) return list;
  const next = list.slice();
  next[index] = { ...track, ...patch };
  return next;
}

/** Consecutive automatic skips allowed before playback stops and says why. */
const MAX_UNREACHABLE_SKIPS = 3;
const MAX_DEAD_TRACK_SKIPS = 12;

export function MobilePlayer() {
  const navigate = useNavigate();

  const { settings } = useSettings();
  const showActivityRef = useRef(settings.showActivityMessages);
  showActivityRef.current = settings.showActivityMessages;
  // Low-priority progress notice — tiny, 40% opacity, bottom-right (out of the
  // playlist sheet's path), short-lived, suppressible via Options.
  const activityToast = useCallback((message: string) => {
    if (!showActivityRef.current) return;
    toast(message, { position: 'bottom-right', className: 'activity-toast', duration: 1800 });
  }, []);

  // User auth
  const { user, isAuthenticated: isUserLoggedIn, signOut } = useAuth();
  
  // Track preferences (persisted)
  const {
    dislikedTracks: persistedDislikedTracks,
    likeTrack: persistLike,
    dislikeTrack: persistDislike,
    isLiked: isTrackLiked,
    isDisliked: isTrackDisliked,
  } = useTrackPreferences(user?.id);

  const {
    credentials,
    isAuthenticated,
    isAuthenticating,
    error: authError,
    startAuth,
    logout
  } = useDiscogsAuth();

  const { isLoading: isLoadingData, error: dataError, fetchRelease } = useDiscogsData(credentials);
  const { resolveMediaForTrack } = useTrackMediaResolver({
    fetchRelease,
    discogsUsername: credentials?.username,
  });
  
  const {
    searchForVideo,
    searchForVideoDetailed,
    isSearching,
    prefetchVideos,
    isQuotaExceeded,
    clearCache,
    getSearchUrl,
  } = useYouTubeSearch();
  const {
    collection: csvCollection,
    wantlist: csvWantlist,
    allTracks: csvAllTracks,
    hasCSVData,
    isLoading: isCSVLoading,
    error: csvError,
    loadCollectionCSV,
    loadWantlistCSV,
    clearAll: clearCSVData,
    clearCollection,
    clearWantlist,
    updateTrack: updateCSVTrack,
  } = useCSVCollection();
  const [discogsTracks, setDiscogsTracks] = useState<Track[]>([]);

  // Helper to update a track in discogsTracks (used by cover art scraper)
  const updateDiscogsTrack = useCallback((updatedTrack: Track) => {
    setDiscogsTracks(prev => {
      const idx = prev.findIndex(t => t.id === updatedTrack.id);
      if (idx === -1 || prev[idx] === updatedTrack) return prev;
      const newTracks = [...prev];
      newTracks[idx] = updatedTrack;
      return newTracks;
    });
    // Also update CSV track if it exists there
    updateCSVTrack(updatedTrack);
  }, [updateCSVTrack]);

  const applyTrackPatch = useCallback((trackId: string, patch: Partial<Track>) => {
    const normalizedPatch = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined)
    ) as Partial<Track>;
    setDiscogsTracks((prev) => patchTrackInList(prev, trackId, normalizedPatch));
    setVerifiedTracks((prev) => patchTrackInList(prev, trackId, normalizedPatch));
  }, []);

  // Releases whose individual tracks are in the library (keyed
  // `${source}-${releaseId}`), from this session's expansions or from the
  // cloud. Their release-level placeholder must never come back.
  const expandedOkRef = useRef<Set<string>>(new Set());
  // Releases the auto-expander has already taken on (same key). A release
  // can be in here without being expanded yet: in flight, or failed.
  const expandedReleaseIdsRef = useRef<Set<string>>(new Set());

  // Cover art arrives for a snapshot of a track taken when the lookup was
  // queued. Only the cover fields are taken from it, so a link found for the
  // track in the meantime is never overwritten by the older copy.
  const applyCoverUpdate = useCallback((updated: Track) => {
    applyTrackPatch(updated.id, { coverUrl: updated.coverUrl, coverUrls: updated.coverUrls });
    updateCSVTrack(updated);
  }, [applyTrackPatch, updateCSVTrack]);

  // Merge CSV tracks with Discogs tracks. The CSV state (and localStorage)
  // keeps one release-level placeholder per release; a placeholder whose
  // release is already expanded is left out, or it would reappear beside its
  // own tracks as an album-titled "track".
  useEffect(() => {
    if (csvAllTracks.length > 0) {
      setDiscogsTracks(prev => {
        // A track already in the library is kept as it is: the in-memory
        // copy carries links and covers found since, which the stored CSV
        // row does not have. Only tracks the library lacks are added.
        const have = new Set(prev.map((t) => t.id));
        const incoming = csvAllTracks.filter(
          (t) =>
            !have.has(t.id) &&
            (t.discogsTrackPosition !== undefined ||
              !t.discogsReleaseId ||
              !expandedOkRef.current.has(releaseKey(t.source, t.discogsReleaseId))),
        );
        // A real import replaces the demo crate rather than mixing with it.
        const kept = prev.some(isDemoTrack) ? prev.filter((t) => !isDemoTrack(t)) : prev;
        if (incoming.length === 0 && kept === prev) return prev;
        return [...kept, ...incoming];
      });
    }
  }, [csvAllTracks]);
  
  // Verification is now handled by the hook
  const [verifiedTracks, setVerifiedTracks] = useState<Track[]>([]);
  
  // Sync verified tracks with discogsTracks for now (until we need separate lists)
  useEffect(() => {
     setVerifiedTracks(discogsTracks);
  }, [discogsTracks]);

  const cacheHydratedRef = useRef<string | null>(null);
  const [currentVideoId, setCurrentVideoId] = useState<string>('');
  const lastSearchedTrackId = useRef<string>('');
  const fallbackAttemptedRef = useRef<Set<string>>(new Set());
  const candidateTriedRef = useRef<Set<string>>(new Set());
  const prefetchedRef = useRef<Set<string>>(new Set());
  const [activeSources, setActiveSources] = useState<SourceType[]>(['collection', 'wantlist']);
  const [hasUserInteracted, setHasUserInteracted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop workspace (≥1024px): docked playlist views beside the player, or
  // the two-deck mixer. The phone keeps the slide-in sheet.
  const isDesktop = useIsDesktop();
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('crate');
  const workspaceVisible = isDesktop && workspaceOpen;
  const decksActive = workspaceVisible && workspaceMode === 'decks';
  // True while a deck has a track loaded. The workspace then stays mounted
  // (hidden if need be) whatever happens to the window or the panel toggle:
  // unmounting it would destroy the decks' players and cut the mix.
  const [decksEngaged, setDecksEngaged] = useState(false);
  const showDecks = useCallback(() => {
    setWorkspaceMode('decks');
    setWorkspaceOpen(true);
  }, []);
  const togglePanel = useCallback(() => {
    if (isDesktop) setWorkspaceOpen((prev) => !prev);
    else setSidebarOpen((prev) => !prev);
  }, [isDesktop]);
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [showReloadConfirm, setShowReloadConfirm] = useState(false);

  // User playlists. Playing one works by narrowing the SAME pipeline rather
  // than pushing a list into usePlayer directly: usePlayer re-merges
  // `initialTracks` whenever the library updates, so a hand-set playlist
  // would be clobbered by the next resolved track. Narrowing here survives
  // that, and shuffle / skip / verification all keep working unchanged.
  const {
    playlists: userPlaylists,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    restorePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    moveTrackById,
    setPlaylistTracks,
    resolvePlaylist,
    storageError: playlistsStorageError,
  } = useUserPlaylists();
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);

  // Filter tracks by active sources - use verified tracks only.
  // `orderedContextKey` is non-null while a user playlist is what's playing:
  // it tells usePlayer the tracks arrive in a hand-set order that "shuffle
  // off" must respect (instead of the artist/album sort used for the library).
  const { filteredTracks, orderedContextKey } = useMemo(() => {
    const active = activePlaylistId
      ? userPlaylists.find((p) => p.id === activePlaylistId)
      : null;
    if (active) {
      const resolved = resolvePlaylist(active, verifiedTracks);
      // An empty resolve means the library hasn't loaded yet — fall through to
      // the library rather than leaving the user staring at an empty player.
      if (resolved.length > 0) return { filteredTracks: resolved, orderedContextKey: active.id as string | null };
    }
    return {
      filteredTracks: verifiedTracks.filter(track => activeSources.includes(track.source)),
      orderedContextKey: null as string | null,
    };
  }, [verifiedTracks, activeSources, activePlaylistId, userPlaylists, resolvePlaylist]);

  // A deleted playlist must not leave the player pinned to a ghost.
  useEffect(() => {
    if (activePlaylistId && !userPlaylists.some((p) => p.id === activePlaylistId)) {
      setActivePlaylistId(null);
    }
  }, [activePlaylistId, userPlaylists]);

  // Sources present in the FULL library (not the filtered playlist) — the
  // sheet's source chips must stay visible for a toggled-off source, or
  // switching one off becomes a one-way door.
  const availableSources = useMemo<SourceType[]>(() => {
    const out: SourceType[] = [];
    if (verifiedTracks.some(t => t.source === 'collection')) out.push('collection');
    if (verifiedTracks.some(t => t.source === 'wantlist')) out.push('wantlist');
    return out;
  }, [verifiedTracks]);

  const handleToggleSource = useCallback((source: SourceType) => {
    setActiveSources(prev => {
      if (prev.includes(source)) {
        if (prev.length === 1) return prev;
        return prev.filter(s => s !== source);
      }
      return [...prev, source];
    });
  }, []);

  const {
    playlist,
    currentTrack,
    currentIndex,
    isPlaying,
    currentTime,
    playerDuration,
    playerRef,
    play,
    pause,
    togglePlay,
    skipNext,
    skipPrev,
    skipNextRelease,
    skipPrevRelease,
    seekTo,
    skipForward,
    skipBackward,
    selectTrack,
    setCurrentIndex,
    setCurrentTime,
    setIsPlaying,
    setPlaylist,
    removeFromPlaylist,
    isShuffle,
    toggleShuffle,
    playFromContext,
    requestContextStart,
  } = usePlayer(filteredTracks, persistedDislikedTracks, { orderedContextKey });

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  // Automatic skips are counted so a run of them cannot go on for ever. A
  // search that could not be reached says nothing about the track, so those
  // get a short allowance; tracks that really have no video get a longer one.
  // Any track that actually plays resets both.
  const unreachableSkipsRef = useRef(0);
  const deadTrackSkipsRef = useRef(0);
  // The track playback stopped on when the allowance ran out; pressing play
  // on it tries again.
  const stalledTrackIdRef = useRef<string | null>(null);
  const [resolveNonce, setResolveNonce] = useState(0);
  // Tracks whose video was reloaded once after a playback error (code 5).
  const reloadedAfterErrorRef = useRef<Set<string>>(new Set());

  // Play a user playlist: in its own order from the top, shuffled, or from a
  // tapped row. If it is already the playing context this is a restart;
  // otherwise the start is queued and applied as the context switches.
  const handlePlayPlaylist = useCallback((id: string, start: ContextStart = {}) => {
    setHasUserInteracted(true);
    if (id === orderedContextKey) {
      playFromContext(start);
    } else {
      requestContextStart(id, start);
      setActivePlaylistId(id);
    }
  }, [orderedContextKey, playFromContext, requestContextStart]);

  const audioController = useAudioController();
  const pitchControl = usePitch();
  const { getDirectAudioUrl } = useDirectAudio();

  // Phase A1 — direct-audio engine state. When a direct stream (yt-dlp/Invidious)
  // resolves for the current video, the <audio> element replaces the YT iframe.
  const [directAudioUrl, setDirectAudioUrl] = useState<string | null>(null);
  const [directDuration, setDirectDuration] = useState(0);
  // Engine-handoff positions: iframe→direct on probe success, direct→iframe on
  // stream failure. Both resume at the elapsed position instead of 0:00.
  const [directHandoffTime, setDirectHandoffTime] = useState(0);
  const iframeResumeAtRef = useRef(0);
  const directAudioRef = useRef<DirectAudioPlayerRef | null>(null);
  const directFailedIds = useRef<Set<string>>(new Set());
  const directConsecutiveFails = useRef(0);

  // When all CSV data is cleared, stop playback and return to title screen
  useEffect(() => {
    if (discogsTracks.length === 0) {
      setHasUserInteracted(false);
      setIsPlaying(false);
      setCurrentVideoId('');
      setCurrentTime(0);
      setPlaylist([]);
      setCurrentIndex(0);
    }
  }, [discogsTracks.length, setCurrentIndex, setCurrentTime, setIsPlaying, setPlaylist]);

  // While the decks own the audio the single player's transport keys are off
  // (Space would otherwise start a third stream under the mix).
  const noop = useCallback(() => {}, []);
  const volumeRef = useRef(audioController.volume);
  volumeRef.current = audioController.volume;
  const setVolume = audioController.setVolume;
  const toggleOptions = useCallback(() => setIsOptionsOpen((prev) => !prev), []);
  const volumeUp = useCallback(() => setVolume(volumeRef.current + 5), [setVolume]);
  const volumeDown = useCallback(() => setVolume(volumeRef.current - 5), [setVolume]);
  // Play/pause from any control. Pressing play on the track automatic
  // skipping stopped at looks for its video again.
  const retryIfStalled = useCallback(() => {
    const track = currentTrackRef.current;
    if (track && stalledTrackIdRef.current === track.id) {
      stalledTrackIdRef.current = null;
      if (!track.youtubeId) setResolveNonce((n) => n + 1);
    }
  }, []);
  const handleTogglePlay = useCallback(() => {
    if (!isPlaying) retryIfStalled();
    togglePlay();
  }, [isPlaying, togglePlay, retryIfStalled]);
  // Play from the lock screen or a media key.
  const handleMediaPlay = useCallback(() => {
    retryIfStalled();
    play();
  }, [retryIfStalled, play]);
  useKeyboardShortcuts({
    onTogglePlay: decksActive ? noop : handleTogglePlay,
    onSkipPrev: decksActive ? noop : skipPrev,
    onSkipNext: decksActive ? noop : skipNext,
    onTogglePlaylist: togglePanel,
    onToggleShuffle: decksActive ? noop : toggleShuffle,
    onToggleOptions: toggleOptions,
    onVolumeUp: volumeUp,
    onVolumeDown: volumeDown,
    onToggleMute: audioController.toggleMute,
    onSkipNextRelease: decksActive ? noop : skipNextRelease,
    onSkipPrevRelease: decksActive ? noop : skipPrevRelease,
  });

  // Entering Decks hands the audio to the two decks: stop the single player.
  useEffect(() => {
    if (decksActive) pause();
  }, [decksActive, pause]);

  // Background Verifier Hook — no quota guard; yt-dlp/Invidious run regardless of API quota
  const { isVerifying, progress: verifyProgress, triggerImmediate } = useBackgroundVerifier({
    tracks: verifiedTracks,
    currentTrack: playlist[currentIndex] || null,
    isPlaying,
    searchForVideo,
    searchForVideoDetailed,
    resolveMediaForTrack,
    updateTrack: updateDiscogsTrack,
    patchTrack: applyTrackPatch,
  });

  // Cover art scraper hook
  const { scrapeCoverArt, batchLoadCoverArtFromDb } = useCoverArtScraper();
  const { upsertTracks, loadTracks, loadTracksResult, applyCachedMetadata, deleteTracks } = useTrackCache();
  const ownerKey = useMemo(() => resolveOwnerKey(credentials?.username), [credentials?.username]);
  const cachedRowsRef = useRef<TrackCacheRow[]>([]);

  // Phase 3 — Build release-level Track[] from Discogs raw API entries.
  // The sync writes release-level placeholders to the cache; the background
  // verifier + track-expansion path later resolves them to per-track entries.
  const releasesToTracks = useCallback(
    (raw: unknown[], source: 'collection' | 'wantlist'): Track[] => {
      const out: Track[] = [];
      for (const entry of raw) {
        const e = entry as { id?: number; basic_information?: Record<string, unknown> };
        const info = (e?.basic_information || {}) as Record<string, unknown>;
        const id = (info?.id as number) ?? e?.id;
        if (!id) continue;
        const artistsArr = (info.artists as Array<{ name?: string }>) || [];
        const labelsArr = (info.labels as Array<{ name?: string }>) || [];
        const genres = (info.genres as string[]) || [];
        const styles = (info.styles as string[]) || [];
        const artistName = (artistsArr[0]?.name || 'Unknown Artist').replace(/\s*\(\d+\)$/, '');
        const cover = (info.cover_image as string) || (info.thumb as string) || '/placeholder.svg';
        out.push({
          id: `${source}-${id}`,
          title: (info.title as string) || 'Unknown',
          artist: artistName,
          album: (info.title as string) || 'Unknown',
          year: (info.year as number) || 0,
          genre: genres[0] || styles[0] || 'Unknown',
          label: labelsArr[0]?.name || 'Unknown',
          duration: 240,
          coverUrl: cover,
          coverUrls: cover ? [cover] : [],
          youtubeId: '',
          youtubeCandidates: [],
          discogsReleaseId: id,
          country: undefined,
          workingStatus: 'pending',
          source,
        });
      }
      return out;
    },
    []
  );

  // What the cloud is known to hold, per track id, as a comparable string
  // (see trackCacheSignature). Rows that load from the cloud are recorded
  // here so they are not written straight back.
  const savedSignaturesRef = useRef<Map<string, string>>(new Map());
  const noteCloudRows = useCallback((rows: TrackCacheRow[]) => {
    // The signature of the track a row turns into (rowToTrack fills gaps such
    // as a missing cover), so a freshly loaded track compares as saved.
    for (const row of rows) savedSignaturesRef.current.set(row.track_id, trackCacheSignature(rowToTrack(row)));
  }, []);

  /**
   * Brings cloud rows into a library that already holds real tracks:
   * - fills what in-memory tracks lack (links, covers);
   * - a release-level placeholder whose individual tracks are in the cloud is
   *   replaced by those tracks, with no Discogs lookup;
   * - with `addMissing` (after a sync), rows the library does not have yet are
   *   added, so new releases show up without a reload.
   */
  const mergeCloudRows = useCallback(
    (prev: Track[], rows: TrackCacheRow[], addMissing: boolean): Track[] => {
      const usable = usableRows(rows);
      if (prev.every(isDemoTrack)) return usable.map(rowToTrack);

      const perTrackRows = new Map<string, TrackCacheRow[]>();
      for (const row of rows) {
        if (!row.track_position || !row.release_id) continue;
        const key = releaseKey(row.source, row.release_id);
        const list = perTrackRows.get(key);
        if (list) list.push(row);
        else perTrackRows.set(key, [row]);
      }

      const merged = applyCachedMetadata(prev, rows);
      const expandedInMemory = new Set<string>();
      for (const t of merged) {
        if (t.discogsTrackPosition !== undefined && t.discogsReleaseId) {
          expandedInMemory.add(releaseKey(t.source, t.discogsReleaseId));
        }
      }

      const replaced = new Set<string>();
      const kept = merged.filter((t) => {
        if (t.discogsTrackPosition !== undefined || !t.discogsReleaseId) return true;
        const key = releaseKey(t.source, t.discogsReleaseId);
        if (!perTrackRows.has(key)) return true;
        replaced.add(key);
        return false;
      });

      const ids = new Set(kept.map((t) => t.id));
      const additions: Track[] = [];
      for (const key of replaced) {
        expandedOkRef.current.add(key);
        expandedReleaseIdsRef.current.add(key);
        for (const row of perTrackRows.get(key)!) {
          if (ids.has(row.track_id)) continue;
          ids.add(row.track_id);
          additions.push(rowToTrack(row));
        }
      }
      if (addMissing) {
        for (const row of usable) {
          if (ids.has(row.track_id)) continue;
          // A placeholder row for a release already expanded here stays out.
          if (!row.track_position && row.release_id && expandedInMemory.has(releaseKey(row.source, row.release_id))) continue;
          ids.add(row.track_id);
          additions.push(rowToTrack(row));
        }
      }
      if (additions.length === 0 && kept.length === merged.length) return merged;
      return [...kept, ...additions];
    },
    [applyCachedMetadata],
  );

  const onSyncComplete = useCallback(async () => {
    if (!ownerKey) return;
    // Reload from cache so newly-synced tracks (and soft-deleted status flips) are
    // reflected in the playlist immediately.
    const allRows = await loadTracks(ownerKey);
    cachedRowsRef.current = allRows;
    if (allRows.length === 0) return;
    noteCloudRows(allRows);
    setDiscogsTracks((prev) => mergeCloudRows(prev, allRows, true));
  }, [ownerKey, loadTracks, noteCloudRows, mergeCloudRows]);

  const [cacheStatus, setCacheStatus] = useState<'loading' | 'empty' | 'has-data'>('loading');

  const discogsSync = useDiscogsSync({
    username: credentials?.username || null,
    session: credentials?.session || null,
    ownerKey,
    releasesToTracks,
    onSyncResult: () => { onSyncComplete(); },
    cacheStatus,
  });

  // Load cached metadata from database for faster future loads. A cloud that
  // cannot be read is NOT treated as empty (that would upload the local
  // library over it and look every release up again): the load is retried,
  // and after three failures the app carries on from this device, still
  // without saving, while the retries continue.
  const [cloudLoadAttempt, setCloudLoadAttempt] = useState(0);
  const [cloudGaveUp, setCloudGaveUp] = useState(false);
  const cloudLoadOwnerRef = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let retryTimer = 0;
    if (cloudLoadOwnerRef.current !== ownerKey) {
      cloudLoadOwnerRef.current = ownerKey;
      setCacheStatus('loading');
      setCloudGaveUp(false);
      if (cloudLoadAttempt !== 0) { setCloudLoadAttempt(0); return; }
    }
    loadTracksResult(ownerKey).then(({ rows, ok }) => {
      if (cancelled) return;
      if (!ok) {
        const failures = cloudLoadAttempt + 1;
        if (failures === 3) {
          setCloudGaveUp(true);
          toast.warning('Can\u2019t reach the cloud library. Working from this device; changes are not being saved for now.', {
            id: 'cloud-load-failed',
            duration: 8000,
          });
        }
        const delay = [5000, 15000, 45000][cloudLoadAttempt] ?? 120000;
        retryTimer = window.setTimeout(() => setCloudLoadAttempt(failures), delay);
        return;
      }
      if (cloudLoadAttempt >= 3) toast.dismiss('cloud-load-failed');
      cachedRowsRef.current = rows;
      noteCloudRows(rows);
      setCloudGaveUp(false);
      setCacheStatus(rows.length > 0 ? 'has-data' : 'empty');
      if (rows.length > 0) {
        setDiscogsTracks((prev) => mergeCloudRows(prev, rows, false));
      }
    });
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [ownerKey, cloudLoadAttempt, loadTracksResult, noteCloudRows, mergeCloudRows]);

  useEffect(() => {
    if (discogsTracks.length === 0 || cachedRowsRef.current.length === 0) return;
    setDiscogsTracks((prev) => applyCachedMetadata(prev, cachedRowsRef.current));
  }, [discogsTracks.length, applyCachedMetadata]);

  // Save changed tracks to the cloud. Only rows whose saved fields differ
  // from what the cloud is known to hold are sent, never the whole library:
  // a full write-back costs megabytes per change and can put an older copy
  // of a row over a newer one saved from another tab or device.
  const examinedRef = useRef<Map<string, Track>>(new Map());
  const dirtyRef = useRef<Map<string, Track>>(new Map());
  const saveTimerRef = useRef<number | null>(null);
  const savingRef = useRef(false);
  const saveFailuresRef = useRef(0);
  const saveOwnerRef = useRef<string | null>(null);
  // Bumped by "Clear data", so a save that was in flight can tell.
  const clearEpochRef = useRef(0);
  const cloudSaveToastId = 'cloud-save-failed';

  const flushCloudSave = useCallback(async () => {
    saveTimerRef.current = null;
    const owner = saveOwnerRef.current;
    if (!owner || savingRef.current) return;
    if (dirtyRef.current.size === 0) {
      // Nothing left to send (the changes were undone): a past failure no
      // longer holds anything back.
      saveFailuresRef.current = 0;
      return;
    }
    savingRef.current = true;
    const epoch = clearEpochRef.current;
    const batch = [...dirtyRef.current.values()];
    let failed = false;
    try {
      await upsertTracks(owner, batch);
    } catch {
      failed = true;
    }
    savingRef.current = false;
    const scheduleNext = () => {
      if (dirtyRef.current.size > 0 && !saveTimerRef.current) {
        saveTimerRef.current = window.setTimeout(() => { void flushCloudSave(); }, 500);
      }
    };
    // "Clear data" ran while the save was in flight: its rows may have landed
    // after the delete, so the delete is repeated.
    if (clearEpochRef.current !== epoch) {
      deleteTracks(owner).catch(() => {});
      scheduleNext();
      return;
    }
    // The owner changed while the save was in flight: what was sent belongs
    // to the old owner, and the new owner's bookkeeping must not be touched.
    if (saveOwnerRef.current !== owner) { scheduleNext(); return; }
    if (failed) {
      // upsertTracks has already retried each chunk once and logged the
      // cause. The rows stay marked as unsaved; say so once and try again
      // later, backing off so a signed-out session or an outage is not
      // hammered on every library change.
      saveFailuresRef.current += 1;
      if (saveFailuresRef.current === 1) {
        toast.warning('Some changes are not saved to the cloud yet. Retrying in the background.', {
          id: cloudSaveToastId,
        });
      }
      const delay = Math.min(30000 * 2 ** (saveFailuresRef.current - 1), 300000);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => { void flushCloudSave(); }, delay);
      return;
    }
    if (saveFailuresRef.current > 0) toast.dismiss(cloudSaveToastId);
    saveFailuresRef.current = 0;
    for (const track of batch) {
      const sent = trackCacheSignature(track);
      savedSignaturesRef.current.set(track.id, sent);
      if (dirtyRef.current.get(track.id) === track) dirtyRef.current.delete(track.id);
      // The track changed while this was being sent (even back to what the
      // cloud held before): the newest copy is what must end up there.
      const latest = examinedRef.current.get(track.id);
      if (latest && latest !== track && trackCacheSignature(latest) !== sent) {
        dirtyRef.current.set(track.id, latest);
      }
    }
    scheduleNext();
  }, [upsertTracks, deleteTracks]);

  useEffect(() => {
    if (!ownerKey) return;
    if (saveOwnerRef.current !== ownerKey) {
      // A different owner (sign-in, sign-out). Tracks on screen were loaded
      // for the previous owner and are not copied under the new key; only
      // what changes from here on is saved for the new owner.
      const firstOwner = saveOwnerRef.current === null;
      saveOwnerRef.current = ownerKey;
      dirtyRef.current.clear();
      saveFailuresRef.current = 0;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (!firstOwner) {
        examinedRef.current.clear();
        savedSignaturesRef.current.clear();
        for (const track of discogsTracks) {
          examinedRef.current.set(track.id, track);
          savedSignaturesRef.current.set(track.id, trackCacheSignature(track));
        }
        return;
      }
    }
    // Wait until the cloud copy for this owner has loaded: until then there
    // is nothing to compare against and everything would look unsaved.
    if (cacheStatus === 'loading') return;
    // Forget tracks that left the library long ago, so the bookkeeping stays
    // in proportion to the library.
    if (examinedRef.current.size > discogsTracks.length * 2 + 1000) {
      const live = new Set(discogsTracks.map((t) => t.id));
      for (const id of examinedRef.current.keys()) {
        if (!live.has(id)) examinedRef.current.delete(id);
      }
    }
    for (const track of discogsTracks) {
      // Demo-crate tracks are session-only: never written to the cloud cache,
      // or they would come back on the next visit posing as a real collection.
      if (isDemoTrack(track)) continue;
      if (examinedRef.current.get(track.id) === track) continue;
      examinedRef.current.set(track.id, track);
      if (savedSignaturesRef.current.get(track.id) === trackCacheSignature(track)) {
        dirtyRef.current.delete(track.id);
      } else {
        dirtyRef.current.set(track.id, track);
      }
    }
    if (dirtyRef.current.size === 0 || savingRef.current) return;
    // After a failure the retry timer paces the saves; it is only (re)started
    // here if it is not running.
    if (saveFailuresRef.current > 0 && saveTimerRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => { void flushCloudSave(); }, 500);
  }, [ownerKey, discogsTracks, cacheStatus, flushCloudSave]);

  useEffect(() => () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
  }, []);

  // Cover art scraping notifications are handled per-track as they update

  const { expandAllDetailed: expandCsvTracks } = useCsvTrackExpander();
  // Failed expansions get up to three tries per session, 45s apart. Before
  // this, a release whose Discogs lookup failed once (rate limit, blip) stayed
  // an album-titled placeholder "track" until the next visit.
  const expandAttemptsRef = useRef<Map<string, number>>(new Map());
  const expandRetryTimerRef = useRef<number | null>(null);
  const [expandRetryTick, setExpandRetryTick] = useState(0);
  // Number of expansion runs in progress (placeholders are being swapped for tracks).
  const [expansionsRunning, setExpansionsRunning] = useState(0);
  useEffect(() => () => {
    if (expandRetryTimerRef.current) window.clearTimeout(expandRetryTimerRef.current);
  }, []);

  /**
   * Expand release-level CSV tracks into individual per-track entries
   * in the background (1 req/sec to respect Discogs rate limit).
   * Old release-level placeholders are replaced as tracks come in.
   */
  const runTrackExpansion = useCallback(
    async (releaseTracks: Track[], source: 'collection' | 'wantlist') => {
      if (releaseTracks.length === 0) return;

      const releaseIds = new Set(releaseTracks.map((t) => t.discogsReleaseId).filter(Boolean));
      activityToast(`Expanding ${releaseIds.size} releases into individual tracks…`);

      setExpansionsRunning((n) => n + 1);
      const { failedReleaseIds } = await expandCsvTracks(releaseTracks, (expandedSoFar, done, total) => {
        // Replace placeholder entries with expanded track entries
        setDiscogsTracks((prev) => {
          // Remove placeholders for releases we've just expanded
          const expandedReleaseIds = new Set(
            expandedSoFar.map((t) => t.discogsReleaseId).filter(Boolean)
          );
          for (const id of expandedReleaseIds) expandedOkRef.current.add(releaseKey(source, id as number));
          const filtered = prev.filter(
            (t) =>
              // Keep tracks from other sources / already-expanded tracks
              t.source !== source ||
              // Keep non-CSV-placeholder IDs (already expanded = has track_position)
              t.discogsTrackPosition !== undefined ||
              // Keep if this release hasn't been expanded yet
              !expandedReleaseIds.has(t.discogsReleaseId)
          );

          // Add the expanded tracks, deduplicating by id
          const existingIds = new Set(filtered.map((t) => t.id));
          const newTracks = expandedSoFar.filter((t) => !existingIds.has(t.id));
          if (newTracks.length === 0 && filtered.length === prev.length) return prev;
          // Tracks arrive from Discogs without links; the ones the cloud
          // already holds for them are filled in here.
          return applyCachedMetadata([...filtered, ...newTracks], cachedRowsRef.current);
        });

        if (done === total) {
          activityToast(`Expanded to individual tracks (${done} releases)`);
        }
      });

      setExpansionsRunning((n) => Math.max(0, n - 1));

      if (failedReleaseIds.length > 0) {
        let retryable = 0;
        for (const releaseId of failedReleaseIds) {
          const key = `${source}-${releaseId}`;
          const attempts = (expandAttemptsRef.current.get(key) ?? 0) + 1;
          expandAttemptsRef.current.set(key, attempts);
          if (attempts < 3) {
            expandedReleaseIdsRef.current.delete(key);
            retryable++;
          }
        }
        if (retryable > 0) {
          activityToast(`${failedReleaseIds.length} releases not expanded yet — retrying shortly`);
          if (expandRetryTimerRef.current) window.clearTimeout(expandRetryTimerRef.current);
          expandRetryTimerRef.current = window.setTimeout(() => setExpandRetryTick((t) => t + 1), 45000);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expandCsvTracks]
  );

  // Auto-expand release-level placeholders into per-track entries. Fires whenever
  // sync (or CSV) adds rows missing `discogsTrackPosition`. Deduped by release id
  // so cached/expanded releases never re-fetch from Discogs (REQ-C7 / D-08).
  // `expandRetryTick` re-runs it for releases whose lookup failed.
  useEffect(() => {
    if (discogsTracks.length === 0) return;
    // Wait for the cloud copy: releases whose tracks are already saved there
    // are restored from it and need no Discogs lookup at all.
    if (cacheStatus === 'loading' && !cloudGaveUp) return;
    const pending = {
      collection: [] as Track[],
      wantlist: [] as Track[],
    };
    for (const t of discogsTracks) {
      if (t.discogsTrackPosition) continue; // already expanded
      if (!t.discogsReleaseId) continue;
      if (t.source !== 'collection' && t.source !== 'wantlist') continue;
      const key = `${t.source}-${t.discogsReleaseId}`;
      if (expandedReleaseIdsRef.current.has(key)) continue;
      expandedReleaseIdsRef.current.add(key);
      pending[t.source].push(t);
    }
    if (pending.collection.length > 0) runTrackExpansion(pending.collection, 'collection');
    if (pending.wantlist.length > 0) runTrackExpansion(pending.wantlist, 'wantlist');
  }, [discogsTracks, runTrackExpansion, expandRetryTick, cacheStatus, cloudGaveUp]);

  const handleVolumeChange = useCallback((value: number[]) => {
    setVolume(value[0]);
  }, [setVolume]);

  // Enforce autoplay when skipping tracks. Retries for ~3s because the iframe
  // may still be remounting when the video changes (e.g. right after the
  // direct-audio engine unmounts on skip) — a single early check would give up
  // before playerRef exists and leave the new track silent.
  useEffect(() => {
    if (!isPlaying || !currentVideoId) return;
    let attempts = 0;
    const intervalId = window.setInterval(() => {
      attempts += 1;
      const yt = playerRef.current;
      if (yt && typeof yt.getPlayerState === 'function') {
        const state = yt.getPlayerState();
        // Already playing (1) or buffering (3) — done.
        if (state === 1 || state === 3) {
          window.clearInterval(intervalId);
          return;
        }
        if (typeof yt.playVideo === 'function') yt.playVideo();
      }
      if (attempts >= 10) window.clearInterval(intervalId);
    }, 300);
    return () => window.clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVideoId, isPlaying]);

  // Persist real duration from YouTube player back to track metadata.
  // Guarded: after a skip, `playerDuration` briefly still holds the PREVIOUS
  // video's duration while `currentTrack` is already the new track — stamping
  // then poisons the new track (and the DB cache) with the old track's length.
  // Only stamp when the player's loaded video is this track's video, and never
  // stamp sub-30s "durations" (that's a bad link, not a track).
  useEffect(() => {
    if (playerDuration >= 30 && currentTrack && currentTrack.duration === 240) {
      const loadedId = typeof playerRef.current?.getVideoData === 'function'
        ? playerRef.current.getVideoData()?.video_id
        : undefined;
      const expectedId = currentVideoId || currentTrack.youtubeId;
      if (!loadedId || !expectedId || loadedId !== expectedId) return;
      applyTrackPatch(currentTrack.id, { duration: Math.round(playerDuration) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerDuration, currentTrack, currentVideoId, applyTrackPatch]);


  // Phase A1 — probe for a direct audio stream whenever the video changes.
  // The iframe plays immediately (no silent gap); when the probe succeeds the
  // <audio> engine takes over at the elapsed position. A 9s race bounds the
  // probe; after 3 consecutive failures the direct path is disabled for the
  // session (stop paying the probe cost on a cold/blocked backend).
  useEffect(() => {
    setDirectAudioUrl(null);
    setDirectDuration(0);
    setDirectHandoffTime(0);
    iframeResumeAtRef.current = 0;
    if (
      !currentVideoId ||
      !hasUserInteracted ||
      directFailedIds.current.has(currentVideoId) ||
      directConsecutiveFails.current >= 3
    ) {
      return;
    }
    let cancelled = false;
    const probedId = currentVideoId;
    // 9s, not 5s: invidious-audio's own budget is ~8s (Invidious race, then
    // Piped race). A shorter client race cut Piped off before it could answer.
    // The wait costs nothing audible — the iframe is already playing.
    let timeoutId = 0;
    const timeout = new Promise<null>((resolve) => {
      timeoutId = window.setTimeout(() => resolve(null), 9000);
    });
    Promise.race([getDirectAudioUrl(probedId), timeout]).then((result) => {
      window.clearTimeout(timeoutId);
      if (!result?.audioUrl) {
        // Counted even if the listener has skipped on, so a backend that
        // never answers is switched off after three tries either way.
        directFailedIds.current.add(probedId);
        directConsecutiveFails.current += 1;
        return;
      }
      if (cancelled) return;
      {
        directConsecutiveFails.current = 0;
        // Hand off mid-play: pick up where the iframe currently is.
        const yt = playerRef.current;
        const elapsed =
          yt && typeof yt.getCurrentTime === 'function' ? yt.getCurrentTime() : 0;
        setDirectHandoffTime(elapsed > 1 ? elapsed : 0);
        setDirectAudioUrl(result.audioUrl);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVideoId, hasUserInteracted, getDirectAudioUrl]);

  // Like/dislike handlers
  const handleLikeTrack = useCallback(() => {
    if (!currentTrack) return;
    persistLike(currentTrack);
  }, [currentTrack, persistLike]);

  const handleDislikeTrack = useCallback(() => {
    if (!currentTrack) return;
    persistDislike(currentTrack);
    removeFromPlaylist(currentTrack.id);
    skipNext();
  }, [currentTrack, persistDislike, removeFromPlaylist, skipNext]);

  const isCacheReady = useCallback(() => {
    const username = credentials?.username;
    if (!username) {
      cacheHydratedRef.current = null;
      return null;
    }

    if (cacheHydratedRef.current === username) {
      return null;
    }

    cacheHydratedRef.current = username;
    return username;
  }, [credentials?.username]);

  useEffect(() => {
    const username = isCacheReady();
    if (!username) return;

    const cache = readDiscogsCache(username);
    if (!cache) return;

    setDiscogsTracks((prev) => (prev.every(isDemoTrack) ? cache.discogsTracks : prev));
  }, [isCacheReady]);

  // Phase 3: useDiscogsSync owns auth-driven loading. It pulls cache, runs a
  // diff sync against Discogs (paginated, page-by-page upsert), soft-deletes
  // removed releases, and onSyncResult triggers a cache reload via onSyncComplete.
  // The legacy fetchAllTracks branch is no longer needed for OAuth users.

  useEffect(() => {
    prefetchedRef.current.clear();
  }, [discogsTracks.length]);

  // Load cover art for Discogs tracks when they change
  const prevDiscogsCountRef = useRef(0);
  useEffect(() => {
    // Only trigger when new tracks are added, not on updates
    if (discogsTracks.length > prevDiscogsCountRef.current && discogsTracks.length > 0) {
      prevDiscogsCountRef.current = discogsTracks.length;
      
      batchLoadCoverArtFromDb(discogsTracks, applyCoverUpdate).then(dbLoadCount => {
        if (dbLoadCount > 0) activityToast(`Loaded ${dbLoadCount} cover arts from cache`);
        scrapeCoverArt(discogsTracks, applyCoverUpdate, true);
      });
    }
  }, [discogsTracks.length, batchLoadCoverArtFromDb, scrapeCoverArt, applyCoverUpdate]);

  // Local fallback copy for a connected account (30-minute TTL; the cloud
  // cache is the primary layer). Written after the library has been quiet for
  // a few seconds and when the page is hidden, never on every change:
  // serialising a large library is tens of milliseconds on the main thread.
  const localCacheRef = useRef<{ username: string; tracks: Track[] } | null>(null);
  const localCacheTimerRef = useRef<number | null>(null);
  const flushLocalCache = useCallback(() => {
    if (localCacheTimerRef.current) window.clearTimeout(localCacheTimerRef.current);
    localCacheTimerRef.current = null;
    const pending = localCacheRef.current;
    localCacheRef.current = null;
    if (pending) writeDiscogsCache(pending.username, pending.tracks);
  }, []);
  useEffect(() => {
    const username = credentials?.username;
    // Same rule as the cloud cache: the demo crate never reaches localStorage.
    if (!username || discogsTracks.length === 0 || discogsTracks.every(isDemoTrack)) return;
    localCacheRef.current = { username, tracks: discogsTracks };
    if (localCacheTimerRef.current) window.clearTimeout(localCacheTimerRef.current);
    localCacheTimerRef.current = window.setTimeout(flushLocalCache, 5000);
  }, [credentials?.username, discogsTracks, flushLocalCache]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushLocalCache(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushLocalCache);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushLocalCache);
      flushLocalCache();
    };
  }, [flushLocalCache]);

  // Track if we've auto-started playback
  const hasAutoStartedRef = useRef(false);

  // Ref mirror of hasUserInteracted — readable inside async callbacks without stale closure
  const hasUserInteractedRef = useRef(false);
  useEffect(() => {
    hasUserInteractedRef.current = hasUserInteracted;
  }, [hasUserInteracted]);

  // Auto-start playback when first track is ready (and actually has a video)
  useEffect(() => {
     if (verifiedTracks.length > 0 && !hasAutoStartedRef.current && hasUserInteracted) {
         const firstTrack = verifiedTracks[0];
         if (firstTrack.youtubeId) {
             // Only auto-start if we have a valid ID
             hasAutoStartedRef.current = true;
         }
     }
  }, [verifiedTracks, hasUserInteracted]);

  // NOTE: usePlayer already merges filteredTracks into the playlist (preserving
  // shuffle/sequential order). A direct setPlaylist(filteredTracks) here would
  // overwrite that order on every track resolution and break shuffle.

  const autoSkip = useCallback((reason: 'unreachable' | 'dead', trackId: string) => {
    if (reason === 'unreachable') unreachableSkipsRef.current += 1;
    else deadTrackSkipsRef.current += 1;
    const unreachable = unreachableSkipsRef.current >= MAX_UNREACHABLE_SKIPS;
    if (unreachable || deadTrackSkipsRef.current >= MAX_DEAD_TRACK_SKIPS) {
      unreachableSkipsRef.current = 0;
      deadTrackSkipsRef.current = 0;
      stalledTrackIdRef.current = trackId;
      setIsPlaying(false);
      // A skip made a moment ago still has a short timer that sets "playing";
      // the stop is repeated after it so the transport shows the truth.
      window.setTimeout(() => {
        if (stalledTrackIdRef.current === trackId) setIsPlaying(false);
      }, 200);
      toast.error(
        unreachable
          ? 'Can\u2019t reach the video search right now. Playback is paused; press play to try again.'
          : 'No playable video found for the last several tracks. Playback is paused; press play or pick a track.',
        { id: 'auto-skip-stopped', duration: 8000 },
      );
      return;
    }
    skipNext();
  }, [skipNext, setIsPlaying]);

  const currentTrackId = currentTrack?.id;

  // Find the video for the active track. Keyed on the track id (and a manual
  // retry counter) only: the track object is replaced whenever any of its
  // fields is patched, and a lookup in flight must survive that.
  useEffect(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    lastSearchedTrackId.current = track.id;

    if (track.youtubeId) {
      setCurrentVideoId(track.youtubeId);
      applyTrackPatch(track.id, { workingStatus: 'working' });
      return;
    }

    const trackId = track.id;
    let isCurrent = true;
    let timedOut = false;
    let settled = false;

    // Silence the previous track while this one is looked up: the old audio
    // must not run on under the new track's title. With no id to show,
    // YouTubePlayer stops its video (no "paused" event is raised, so the play
    // intent survives and the new video starts by itself once it is found).
    setCurrentVideoId('');

    // After 3s without an answer, move on. The lookup has not said the track
    // is dead, so its status is left alone; a late answer is still recorded.
    const timeoutId = window.setTimeout(() => {
      if (!isCurrent || settled) return;
      if (!hasUserInteractedRef.current) return;
      // Linked in the meantime (verifier, cloud load): it is loading or about
      // to; the player picks the id up from the track itself.
      const live = currentTrackRef.current;
      if (live && live.id === trackId && live.youtubeId) return;
      // Never skip a track that is producing sound (it can have picked up a
      // link from the background verifier in the meantime).
      const yt = playerRef.current;
      if (yt && typeof yt.getPlayerState === 'function') {
        const state = yt.getPlayerState();
        if (state === 1 /* playing */ || state === 3 /* buffering */) return;
      }
      timedOut = true;
      autoSkip('unreachable', trackId);
    }, 3000);

    type Found = {
      videoId: string;
      outcome: 'found' | 'none' | 'error';
      youtubeCandidates?: string[];
      coverUrl?: string;
      coverUrls?: string[];
    };
    (async (): Promise<Found> => {
      try {
        const media = await resolveMediaForTrack(track);
        // 'in' narrowing: with strict:false, the provider===null union member is
        // not excluded by a discriminant check, so narrow by property presence.
        if (media.provider === 'youtube' && 'youtubeId' in media && media.youtubeId) {
          return {
            videoId: media.youtubeId,
            outcome: 'found',
            youtubeCandidates: media.youtubeCandidates,
            coverUrl: media.coverUrl,
            coverUrls: media.coverUrls,
          };
        }
      } catch {
        // A failed release lookup is not a verdict; the search below decides.
      }
      try {
        return await searchForVideoDetailed(track);
      } catch {
        return { videoId: '', outcome: 'error' };
      }
    })().then(({ videoId, outcome, youtubeCandidates, coverUrl, coverUrls }) => {
      settled = true;
      window.clearTimeout(timeoutId);
      // The background verifier can have linked this track while the lookup
      // ran, and that video may already be playing. It is never swapped out
      // or skipped because of what this lookup found afterwards.
      const live = currentTrackRef.current;
      const linkedMeanwhile = live && live.id === trackId ? live.youtubeId : '';
      if (linkedMeanwhile) {
        if (isCurrent) setCurrentVideoId(linkedMeanwhile);
        if (outcome === 'found') applyTrackPatch(trackId, { coverUrl, coverUrls });
        return;
      }
      if (outcome === 'found' && videoId) {
        // Worth keeping even if the listener has moved on.
        applyTrackPatch(trackId, {
          youtubeId: videoId,
          youtubeCandidates,
          coverUrl,
          coverUrls,
          workingStatus: 'working',
        });
        if (isCurrent) setCurrentVideoId(videoId);
        return;
      }
      // Only "the search answered and has nothing" marks a track as dead.
      if (outcome === 'none') applyTrackPatch(trackId, { workingStatus: 'non_working' });
      // On the title screen nothing is skipped; and a track the 3s timer
      // already moved on from is not skipped twice.
      if (!isCurrent || timedOut || !hasUserInteractedRef.current) return;
      autoSkip(outcome === 'none' ? 'dead' : 'unreachable', trackId);
    });

    return () => {
      isCurrent = false;
      window.clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackId, resolveNonce]);

  // Pre-fetch YouTube IDs for next 4 tracks
  useEffect(() => {
    if (!playlist.length || currentIndex < 0) return;

    const upcomingTracks = playlist
      .slice(currentIndex + 1, currentIndex + 5)
      .filter((t) => !t.youtubeId && !prefetchedRef.current.has(t.id));

    if (upcomingTracks.length === 0) return;

    upcomingTracks.forEach((t) => prefetchedRef.current.add(t.id));

    prefetchVideos(upcomingTracks).then((results) => {
      // An empty answer here can be a failed request as easily as a missing
      // video, so it does not mark the track; the lookup at play time decides.
      results.forEach((videoId, trackId) => {
        if (videoId) applyTrackPatch(trackId, { youtubeId: videoId, workingStatus: 'working' });
      });
    });
  }, [currentIndex, playlist, prefetchVideos, applyTrackPatch]);

  const handlePlayerStateChange = useCallback((state: number) => {
    if (state === 0) skipNext();
    if (state === 1) {
      // Something is audibly playing: the automatic-skip allowances start over.
      unreachableSkipsRef.current = 0;
      deadTrackSkipsRef.current = 0;
      stalledTrackIdRef.current = null;
      const playingId = currentTrackRef.current?.id;
      if (playingId) reloadedAfterErrorRef.current.delete(playingId);
      setIsPlaying(true);
    }
    if (state === 2) setIsPlaying(false);
  }, [skipNext, setIsPlaying]);


  // Phase A1 — direct-audio engine callbacks.
  const handleDirectEnded = useCallback(() => {
    skipNext();
  }, [skipNext]);

  const handleDirectError = useCallback(() => {
    // Stream URL went bad (expired signature, network) — fall back to the
    // iframe for this video and never re-probe it this session. Resume at the
    // elapsed position, not 0:00.
    iframeResumeAtRef.current = directAudioRef.current?.getCurrentTime() || 0;
    if (currentVideoId) directFailedIds.current.add(currentVideoId);
    setDirectAudioUrl(null);
  }, [currentVideoId]);

  const handleDirectTimeUpdate = useCallback((t: number) => {
    setCurrentTime(t);
    const d = directAudioRef.current?.getDuration() || 0;
    setDirectDuration((prev) => (d > 0 && Math.abs(prev - d) > 1 ? d : prev));
  }, [setCurrentTime]);

  const handleAudioElement = useCallback((el: HTMLAudioElement | null) => {
    audioController.attachAudioElement(el);
    pitchControl.attachAudio(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioController.attachAudioElement, pitchControl.attachAudio]);

  // Seek routes to whichever engine is live.
  const handleSeek = useCallback((time: number) => {
    if (directAudioRef.current && directAudioUrl) {
      directAudioRef.current.seekTo(time);
      setCurrentTime(time);
    } else {
      seekTo(time);
    }
  }, [directAudioUrl, seekTo, setCurrentTime]);

  // Phase A2 — lock-screen metadata + transport.
  useMediaSession({
    track: currentTrack,
    isPlaying,
    onPlay: handleMediaPlay,
    onPause: pause,
    onNext: skipNext,
    onPrev: skipPrev,
    onSeek: handleSeek,
    positionSeconds: currentTime,
    durationSeconds: directAudioUrl
      ? directDuration || currentTrack?.duration || 0
      : playerDuration || currentTrack?.duration || 0,
  });

  const currentVideoIdRef = useRef(currentVideoId);
  currentVideoIdRef.current = currentVideoId;

  const handlePlayerError = useCallback(
    async (code: number) => {
      const track = currentTrackRef.current;
      if (!track) return;
      const trackId = track.id;
      const videoId = currentVideoIdRef.current || track.youtubeId || '';
      const stillCurrent = () => currentTrackRef.current?.id === trackId;
      // The player can raise an error while this track has no video at all
      // (nothing loaded, or the previous video just stopped). That says
      // nothing about this track.
      if (!videoId) return;
      // An error that belongs to a video other than this track's (a late
      // event from the previous one) says nothing about this track.
      const player = playerRef.current;
      const loadedId = player && typeof player.getVideoData === 'function' ? player.getVideoData()?.video_id : undefined;
      if (loadedId && videoId && loadedId !== videoId) return;

      if (code === 5) {
        // An HTML5 playback error is often transient and says nothing about
        // the video: reload it once where it stopped, then move on without
        // marking the track as dead.
        const yt = playerRef.current;
        if (!reloadedAfterErrorRef.current.has(trackId) && videoId && yt && typeof yt.loadVideoById === 'function') {
          reloadedAfterErrorRef.current.add(trackId);
          const at = typeof yt.getCurrentTime === 'function' ? yt.getCurrentTime() : 0;
          yt.loadVideoById(videoId);
          if (at > 1 && typeof yt.seekTo === 'function') yt.seekTo(at, true);
          return;
        }
        autoSkip('unreachable', trackId);
        return;
      }

      if (code === 100 || code === 2) {
        // Video removed or id invalid: mark as non-working and skip.
        applyTrackPatch(trackId, { workingStatus: 'non_working' });
        autoSkip('dead', trackId);
        return;
      }

      if (code !== 150 && code !== 101) return;

      // Phase A3 — before any network re-search, try the already-cached
      // alternate candidate (youtube2). Free, instant, quota-less.
      if (!candidateTriedRef.current.has(trackId)) {
        candidateTriedRef.current.add(trackId);
        const cachedAlt = (track.youtubeCandidates || []).find((id) => id && id !== videoId);
        if (cachedAlt) {
          setCurrentVideoId(cachedAlt);
          applyTrackPatch(trackId, { youtubeId: cachedAlt, workingStatus: 'working' });
          return;
        }
      }

      if (fallbackAttemptedRef.current.has(trackId)) {
        // Already tried fallback, keep track in list but skip.
        applyTrackPatch(trackId, { workingStatus: 'non_working' });
        autoSkip('dead', trackId);
        return;
      }

      fallbackAttemptedRef.current.add(trackId);

      let result: { videoId: string; outcome: 'found' | 'none' | 'error' };
      try {
        result = await searchForVideoDetailed(track, { force: true, maxResults: 8 });
      } catch {
        result = { videoId: '', outcome: 'error' };
      }

      // The search took a while: the listener may be on another track by now.
      // What was learned about THIS track is kept, but nothing is done to
      // whatever is playing.
      if (result.outcome === 'found' && result.videoId && result.videoId !== videoId) {
        applyTrackPatch(trackId, { youtubeId: result.videoId, workingStatus: 'working' });
        if (stillCurrent()) setCurrentVideoId(result.videoId);
        return;
      }
      if (result.outcome === 'error') {
        // No verdict: the same repair may be tried again later this session.
        fallbackAttemptedRef.current.delete(trackId);
        if (stillCurrent()) autoSkip('unreachable', trackId);
        return;
      }

      // No alternative found - keep row but skip.
      applyTrackPatch(trackId, { workingStatus: 'non_working' });
      if (stillCurrent()) autoSkip('dead', trackId);
    },
    [searchForVideoDetailed, autoSkip, applyTrackPatch, playerRef]
  );

  // Bad-link repair: a "track" that reports a sub-30s duration against a
  // multi-minute expectation is a teaser/Short that got persisted as the
  // canonical link. Route it through the same recovery as a player error —
  // cached alternate candidate first, then a forced re-search (refresh:true
  // also overwrites the poisoned youtube_videos row with a better match).
  const badDurationHandledRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (
      playerDuration > 0 && playerDuration < 30 &&
      currentTrack && (currentTrack.duration === 240 || currentTrack.duration >= 90) &&
      !badDurationHandledRef.current.has(currentTrack.id)
    ) {
      const loadedId = typeof playerRef.current?.getVideoData === 'function'
        ? playerRef.current.getVideoData()?.video_id
        : undefined;
      if (!loadedId || loadedId !== (currentVideoId || currentTrack.youtubeId)) return;
      badDurationHandledRef.current.add(currentTrack.id);
      handlePlayerError(150);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerDuration, currentTrack, currentVideoId, handlePlayerError]);

  // Per-source reload — re-pulls that source's rows from the cloud cache
  // (discogs_track_cache) and rebuilds the local slice, picking up rescan
  // link updates or imports made from another device. Placeholder rows are
  // allowed to re-expand.
  const reloadSource = useCallback(async (source: 'collection' | 'wantlist') => {
    const rows = await loadTracks(ownerKey, source);
    if (rows.length === 0) {
      toast.info(`No cached ${source} rows in the cloud yet`);
      return;
    }
    noteCloudRows(rows);
    const fromDb: Track[] = usableRows(rows).map(rowToTrack);
    // Let placeholders from the fresh pull re-expand
    for (const key of [...expandedReleaseIdsRef.current]) {
      if (key.startsWith(`${source}-`)) expandedReleaseIdsRef.current.delete(key);
    }
    // ...but releases whose individual tracks came back are done.
    for (const row of rows) {
      if (row.track_position && row.release_id) {
        const key = releaseKey(row.source, row.release_id);
        expandedOkRef.current.add(key);
        expandedReleaseIdsRef.current.add(key);
      }
    }
    setDiscogsTracks((prev) => [...prev.filter((t) => t.source !== source), ...fromDb]);
    toast.success(`Reloaded ${fromDb.length} ${source} tracks from cloud cache`);
  }, [loadTracks, ownerKey, noteCloudRows]);

  // Demo mode helper - open current track in YouTube
  const handleOpenInYouTube = useCallback(() => {
    if (currentTrack) {
      window.open(getSearchUrl(currentTrack), '_blank');
    }
  }, [currentTrack, getSearchUrl]);

  const sourceLabel = useMemo(() => {
    const c = activeSources.includes('collection');
    const w = activeSources.includes('wantlist');
    if (discogsTracks.length > 0 && discogsTracks.every(isDemoTrack)) return 'Demo crate · Electro & Techno';
    return c && w ? 'Collection & Wantlist' : c ? 'Collection' : 'Wantlist';
  }, [activeSources, discogsTracks]);

  const handleStartListening = useCallback(() => {
    // If audio is already preloaded for a different track, sync to what's actually playing
    if (currentVideoId) {
      const playingIdx = playlist.findIndex(t => t.youtubeId === currentVideoId);
      if (playingIdx !== -1 && playingIdx !== currentIndex) {
        setCurrentIndex(playingIdx);
        setCurrentTime(0);
      }
    }
    setHasUserInteracted(true);
  }, [currentVideoId, playlist, currentIndex, setCurrentIndex, setCurrentTime]);

  // Demo crate — a session-only library so the app can be tried with no login
  // and no CSV. Only offered while the library is empty (see title screen).
  const handleLoadDemo = useCallback(() => {
    setDiscogsTracks(DEMO_TRACKS);
    setHasUserInteracted(true);
    toast.success(`Demo crate loaded — ${DEMO_TRACKS.length} electro & techno cuts`);
  }, []);

  // `?demo` deep link (used by the link-in-bio page): land straight in the
  // crate. Safe for returning users — a real library replaces demo tracks as
  // soon as it loads from localStorage or the cloud cache.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('demo')) handleLoadDemo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // CSV upload handlers with toast notifications and cover art scraping
  const handleCollectionCSVUpload = async (file: File) => {
    try {
      setIsPlaying(false);
      setCurrentVideoId('');

      const releaseTracks = await loadCollectionCSV(file);
      toast.success(`Loaded ${releaseTracks.length} releases from CSV — expanding tracks…`);

      if (releaseTracks.length > 0) {
        // The import is saved to the cloud by the changed-rows saver (the
        // tracks are new, so all of them count as changed); a failure there
        // is reported and retried without holding up the import.
        triggerImmediate();
        // Background: expand each release into individual tracks
        runTrackExpansion(releaseTracks, 'collection');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load CSV');
    }
  };

  const handleWantlistCSVUpload = async (file: File) => {
    try {
      setIsPlaying(false);
      setCurrentVideoId('');

      const releaseTracks = await loadWantlistCSV(file);
      toast.success(`Loaded ${releaseTracks.length} releases from CSV — expanding tracks…`);

      if (releaseTracks.length > 0) {
        // The import is saved to the cloud by the changed-rows saver (the
        // tracks are new, so all of them count as changed); a failure there
        // is reported and retried without holding up the import.
        triggerImmediate();
        // Background: expand each release into individual tracks
        runTrackExpansion(releaseTracks, 'wantlist');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load CSV');
    }
  };

  // "Clear data": this device and the cloud copy. Nothing pending may be
  // written afterwards, and a cloud delete that fails is said out loud.
  const handleClearData = useCallback(() => {
    clearCSVData();
    clearCollection();
    clearWantlist();
    clearCache();
    // Drop every pending or remembered save first, so nothing recreates the
    // rows that are about to be deleted.
    clearEpochRef.current += 1;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    dirtyRef.current.clear();
    examinedRef.current.clear();
    savedSignaturesRef.current.clear();
    saveFailuresRef.current = 0;
    if (localCacheTimerRef.current) window.clearTimeout(localCacheTimerRef.current);
    localCacheTimerRef.current = null;
    localCacheRef.current = null;
    if (credentials?.username) clearDiscogsCache(credentials.username);
    deleteTracks(ownerKey).catch(() => {
      toast.error('Cleared on this device, but the cloud copy could not be deleted. Try "Clear data" again when you are online.');
    });
    setDiscogsTracks([]);
    setCurrentVideoId('');
    setHasUserInteracted(false);
    cachedRowsRef.current = [];
    cacheHydratedRef.current = null;
    hasAutoStartedRef.current = false;
    lastSearchedTrackId.current = '';
    prefetchedRef.current.clear();
    fallbackAttemptedRef.current.clear();
    candidateTriedRef.current.clear();
    reloadedAfterErrorRef.current.clear();
    expandedReleaseIdsRef.current.clear();
    expandedOkRef.current.clear();
    expandAttemptsRef.current.clear();
  }, [clearCSVData, clearCollection, clearWantlist, clearCache, credentials?.username, deleteTracks, ownerKey]);

  // Retry a non_working track on demand (from playlist click)
  const handleClearCSV = () => {
    clearCSVData();
    setDiscogsTracks([]);
    toast.success('CSV data cleared');
  };

  const handleClearCollection = () => {
    clearCollection();
    setDiscogsTracks(prev => prev.filter(t => t.source !== 'collection'));
  };

  const handleClearWantlist = () => {
    clearWantlist();
    setDiscogsTracks(prev => prev.filter(t => t.source !== 'wantlist'));
  };

  // Decks: find a playable video for a track that has none yet, and keep it
  // (the same patch the single player applies), so loading a deck also
  // resolves the track for everything else.
  const resolveVideoIdForDeck = useCallback(async (track: Track, failedIds: string[] = []): Promise<string | null> => {
    const usable = (id?: string | null): id is string => !!id && !failedIds.includes(id);
    if (usable(track.youtubeId)) return track.youtubeId;
    try {
      // A deck found the saved video unplayable: the cached alternate first
      // (free), then a forced re-search, the same order the single player uses.
      const cachedAlt = (track.youtubeCandidates || []).find(usable);
      if (cachedAlt) {
        applyTrackPatch(track.id, { youtubeId: cachedAlt, workingStatus: 'working' });
        return cachedAlt;
      }
      if (failedIds.length === 0) {
        const media = await resolveMediaForTrack(track);
        if (media.provider === 'youtube' && 'youtubeId' in media && usable(media.youtubeId)) {
          applyTrackPatch(track.id, {
            youtubeId: media.youtubeId,
            youtubeCandidates: media.youtubeCandidates,
            workingStatus: 'working',
          });
          return media.youtubeId;
        }
      }
      const found = await searchForVideo(track, failedIds.length > 0 ? { force: true, maxResults: 8 } : undefined);
      if (usable(found)) {
        applyTrackPatch(track.id, { youtubeId: found, workingStatus: 'working' });
        return found;
      }
      return null;
    } catch {
      return null;
    }
  }, [resolveMediaForTrack, searchForVideo, applyTrackPatch]);

  // One set of props for the playlist panel, wherever it is shown: the
  // phone's sheet, or each docked view of the desktop workspace. Memoised so
  // the panel (itself memoised) does not re-render on every playback tick.
  const exitPlaylist = useCallback(() => setActivePlaylistId(null), []);
  const libraryLoading = (cacheStatus === 'loading' && !cloudGaveUp) || expansionsRunning > 0 || discogsSync.isSyncing;
  const discogsUsername = credentials?.username;
  const userEmail = user?.email;
  const panelProps = useMemo(() => ({
    playlist,
    currentIndex,
    onSelectTrack: selectTrack,
    isDiscogsAuthenticated: isAuthenticated,
    discogsUsername,
    onDisconnectDiscogs: logout,
    isUserLoggedIn,
    userEmail,
    onSignOut: signOut,
    activeSources,
    onToggleSource: handleToggleSource,
    onSetSources: setActiveSources,
    availableSources,
    userPlaylists,
    activePlaylistId,
    libraryTracks: verifiedTracks,
    onPlayPlaylist: handlePlayPlaylist,
    onExitPlaylist: exitPlaylist,
    onCreatePlaylist: createPlaylist,
    onDeletePlaylist: deletePlaylist,
    onRestorePlaylist: restorePlaylist,
    onRenamePlaylist: renamePlaylist,
    onAddTrackToPlaylist: addTrackToPlaylist,
    onRemoveTrackFromPlaylist: removeTrackFromPlaylist,
    onMoveTrackInPlaylist: moveTrackById,
    onSetPlaylistTracks: setPlaylistTracks,
    playlistsStorageError,
    libraryLoading,
  }), [
    playlist, currentIndex, selectTrack, isAuthenticated, discogsUsername, logout, isUserLoggedIn,
    userEmail, signOut, activeSources, handleToggleSource, availableSources, userPlaylists,
    activePlaylistId, verifiedTracks, handlePlayPlaylist, exitPlaylist, createPlaylist, deletePlaylist,
    restorePlaylist, renamePlaylist, addTrackToPlaylist, removeTrackFromPlaylist, moveTrackById,
    setPlaylistTracks, playlistsStorageError, libraryLoading,
  ]);

  // Loading states
  if (isAuthenticating) {
    return (
      <div className="flex flex-col items-center justify-center h-screen supports-[height:100dvh]:h-dvh bg-background gap-4">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
        <p className="text-muted-foreground">Connecting to Discogs...</p>
      </div>
    );
  }

  if (isAuthenticated && isLoadingData && discogsTracks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-screen supports-[height:100dvh]:h-dvh bg-background gap-4">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
        <p className="text-muted-foreground">Loading your collection from Discogs...</p>
      </div>
    );
  }

  // Title screen
  if (!hasUserInteracted) {
    return (
      <>
        {/* Hidden YouTube player for preload */}
        <div className="fixed opacity-0 pointer-events-none" style={{ width: '320px', height: '180px', bottom: '-300px', right: 0 }}>
          <YouTubePlayer
            videoId={currentVideoId || currentTrack?.youtubeId || ''}
            searchQuery={!currentVideoId && !currentTrack?.youtubeId && currentTrack ? `${currentTrack.artist} ${currentTrack.title}` : undefined}
            isPlaying={false}
            showVideo={false}
            playerRef={playerRef}
            onStateChange={handlePlayerStateChange}
            onError={handlePlayerError}
            onReady={() => { audioController.attachYTPlayer(playerRef.current); }}
          />
        </div>
        <MobileTitleScreen
          isDiscogsAuthenticated={isAuthenticated}
          isDiscogsAuthenticating={isAuthenticating}
          discogsUsername={credentials?.username}
          discogsError={authError || dataError}
          onConnectDiscogs={startAuth}
          onDisconnectDiscogs={logout}
          isUserLoggedIn={isUserLoggedIn}
          userEmail={user?.email}
          onSignOut={signOut}
          onNavigateAuth={() => navigate('/auth')}
          activeSources={activeSources}
          onToggleSource={handleToggleSource}
          onStartListening={handleStartListening}
          onLoadDemo={handleLoadDemo}
          trackCount={verifiedTracks.length}
          isVerifying={isVerifying}
          verifyProgress={verifyProgress}
          hasCSVData={verifiedTracks.length > 0}
          csvCollectionCount={verifiedTracks.filter(t => t.source === 'collection').length}
          csvWantlistCount={verifiedTracks.filter(t => t.source === 'wantlist').length}
          onCollectionCSVUpload={handleCollectionCSVUpload}
          onWantlistCSVUpload={handleWantlistCSVUpload}
          onClearCollection={handleClearCollection}
          onClearWantlist={handleClearWantlist}
          csvError={csvError}
          isCSVLoading={isCSVLoading}
        />
      </>
    );
  }

  // Main player view
  return (
    <div
      className="flex flex-col lg:flex-row h-screen supports-[height:100dvh]:h-dvh bg-background overflow-hidden"
      data-desktop-workspace={workspaceVisible ? '' : undefined}
    >
      <div
        className={`flex flex-col flex-1 safe-area overflow-hidden min-w-0 max-w-[440px] mx-auto w-full ${
          isDesktop && workspaceOpen ? 'lg:mx-0 lg:flex-none lg:w-[420px] lg:border-r lg:border-border' : ''
        } ${decksActive ? 'lg:hidden' : ''}`}
      >
      {/* Header */}
      <header className="flex items-center justify-between px-3 sm:px-4 py-2 border-b border-border shrink-0 gap-2">
        {/* Logo — Option A: Vinyl aesthetic. Click to return to onboarding. */}
        <button
          onClick={() => setShowReloadConfirm(true)}
          className="flex items-center gap-2 group focus:outline-none shrink-0"
          aria-label="Discogs Stream — click to reload"
        >
          <div className="relative w-8 h-8 rounded-full bg-gradient-to-br from-primary/30 via-primary/10 to-transparent border border-primary/20 flex items-center justify-center">
            <Disc3 className="w-[18px] h-[18px] text-primary transition-transform duration-1000 group-hover:rotate-180" />
          </div>
          <div className="flex flex-col items-start leading-none">
            <span className="text-[17px] font-black text-foreground tracking-[-0.03em] leading-none">Discogs</span>
            <span className="text-[9px] font-semibold text-foreground/20 ml-4 mt-0.5 tracking-[0.2em] leading-none uppercase">Stream</span>
          </div>
        </button>

        {/* Centre: track count + source — fills the space between logo and buttons */}
        <div className="flex-1 flex flex-col items-center min-w-0 px-1">
          <span className="text-[10px] text-muted-foreground/70 truncate">
            {currentTrack?.source === 'wantlist' ? '♡ Wantlist' : '◎ Collection'}
          </span>
          <span className="text-[9px] text-muted-foreground/45 truncate">
            {playlist.length} tracks · {sourceLabel}
          </span>
        </div>

        {/* Settings + Menu */}
        <div className="flex items-center gap-1 shrink-0">
          {decksEngaged && !decksActive && (
            <button
              type="button"
              onClick={showDecks}
              disabled={!isDesktop}
              title={isDesktop ? 'The decks still have tracks loaded. Show them.' : 'The decks still have tracks loaded. Widen the window to get back to them.'}
              className="h-7 px-2 rounded-full border border-primary/50 text-[10px] font-semibold uppercase tracking-wide text-primary hover:bg-primary/10 disabled:opacity-60"
            >
              Decks live
            </button>
          )}
          <SettingsDialog
            open={isOptionsOpen}
            onOpenChange={setIsOptionsOpen}
            onClearData={handleClearData}
            playlistTracks={playlist}
            isDiscogsAuthenticated={isAuthenticated}
            discogsUsername={credentials?.username}
            onConnectDiscogs={startAuth}
            onDisconnectDiscogs={logout}
            onCollectionCSVUpload={handleCollectionCSVUpload}
            onWantlistCSVUpload={handleWantlistCSVUpload}
            isSyncing={discogsSync.isSyncing}
            isRescanning={discogsSync.isRescanning}
            lastSyncAt={discogsSync.lastSyncAt}
            lastRescanAt={discogsSync.lastRescanAt}
            syncError={discogsSync.error}
            onSyncNow={discogsSync.syncNow}
            onReloadCollection={() => reloadSource('collection')}
            onReloadWantlist={() => reloadSource('wantlist')}
          />
          <button
            onClick={togglePanel}
            aria-label={isDesktop ? (workspaceOpen ? 'Hide playlist views' : 'Show playlist views') : 'Open playlist'}
            aria-pressed={isDesktop ? workspaceOpen : undefined}
            className="w-10 h-10 flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </header>

      {/* Reload confirmation dialog */}
      {showReloadConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-card border border-border rounded-2xl p-6 mx-4 shadow-2xl max-w-xs w-full">
            <h2 className="text-base font-semibold text-foreground mb-1">Return to start?</h2>
            <p className="text-sm text-muted-foreground mb-5">
              Takes you back to the import screen. Your collection data is preserved.{decksEngaged ? ' The decks will stop and their loaded tracks will be cleared.' : ''}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowReloadConfirm(false)}
                className="flex-1 px-4 py-2 rounded-xl border border-border text-sm text-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { setHasUserInteracted(false); setShowReloadConfirm(false); }}
                className="flex-1 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 flex flex-col px-3 sm:px-4 pt-8 pb-2 overflow-y-auto overscroll-contain min-h-0">
        {/* Album cover — width-only clamp + aspect-ratio:1 so Safari always derives
             height from width in a single layout pass, preventing oval distortion.
             data-vinyl-container activates the Safari max-size guard in index.css  */}
        <div
          data-vinyl-container
          className="relative mx-auto mb-7 shrink-0"
          style={{ width: 'clamp(212px, 33svh, 295px)', aspectRatio: '1 / 1' }}
        >
          <MobileAlbumCover
            track={currentTrack}
            isPlaying={isPlaying}
            onClick={handleTogglePlay}
          />
        </div>

        {/* Track info */}
        <MobileTrackInfo track={currentTrack} />

        {/* Divider above waveform */}
        <div className="border-t border-border/50 my-2 shrink-0" />

        {/* Timeline */}
        <MobileTimeline
          currentTime={currentTime}
          duration={
            directAudioUrl
              ? directDuration || currentTrack?.duration || 0
              : playerDuration || currentTrack?.duration || 0
          }
          onSeek={handleSeek}
          trackId={currentTrack?.id}
        />

        {/* Phase A5 — ±8% pitch fader (turntable behavior; direct-audio only,
            the YT iframe can't do continuous rates) */}
        {directAudioUrl && (
          <div className="px-1 pt-1 shrink-0">
            <PitchSlider
              pitch={pitchControl.pitch}
              onChange={pitchControl.setPitch}
              onReset={pitchControl.resetPitch}
              color={pitchControl.pitchColor}
              compact
            />
          </div>
        )}

        {/* Divider + deliberate space before transport — transport sits ~8% higher */}
        <div className="border-t border-border/50 mt-1.5 mb-1 shrink-0" />

        {/* Transport controls */}
        <MobileTransportControls
          trackId={currentTrack?.id}
          direct={!!directAudioUrl}
          isPlaying={isPlaying}
          isLiked={currentTrack ? isTrackLiked(currentTrack.id) : false}
          isDisliked={currentTrack ? isTrackDisliked(currentTrack.id) : false}
          isShuffle={isShuffle}
          volume={audioController.volume}
          onTogglePlay={handleTogglePlay}
          onPrevious={skipPrev}
          onNext={skipNext}
          onSkipBackward={directAudioUrl ? (seconds = 5) => skipDirect(directAudioRef.current, -seconds, setCurrentTime) : skipBackward}
          onSkipForward={directAudioUrl ? (seconds = 5) => skipDirect(directAudioRef.current, seconds, setCurrentTime) : skipForward}
          onLike={handleLikeTrack}
          onDislike={handleDislikeTrack}
          onToggleShuffle={toggleShuffle}
          onVolumeChange={handleVolumeChange}
        />

        {/* Bottom status bar — always rendered to prevent layout shift */}
        <div className="mt-2 shrink-0">
          {/* div line */}
          <div className="border-t border-border/30" />
          <div className="px-1 pt-1.5 pb-1">
            {/* Quota row — positive fallback indicator */}
            <div className={`flex items-center gap-2 justify-center transition-opacity duration-200 ${isQuotaExceeded ? 'opacity-100' : 'opacity-0 pointer-events-none select-none'}`}>
              <span className="text-[11px] text-muted-foreground/60">API quota reached — using fallback search</span>
              <button
                onClick={handleOpenInYouTube}
                className="text-[11px] text-muted-foreground/50 hover:text-muted-foreground hover:underline shrink-0"
              >
                Open in YouTube ↗
              </button>
            </div>
            {/* space */}
            <div className="mt-1" />
            {/* div */}
            <div className="border-t border-border/20" />
            {/* space after div */}
            <div className="mt-2" />
            {/* Finding stream — always rendered to prevent layout shift */}
            <p className={`text-[11px] text-center tracking-wide transition-opacity duration-200 ${isSearching ? 'opacity-100 text-muted-foreground/50' : 'opacity-0 select-none'}`}>
              Finding stream...
            </p>
          </div>
        </div>

      </main>

      {/* Hidden audio engine — the iframe plays immediately so there is never
          a silent gap; the direct <audio> stream (Phase A1) takes over at the
          elapsed position once its probe resolves. Mutually exclusive mounts. */}
      {directAudioUrl ? (
        <DirectAudioPlayer
          ref={directAudioRef}
          audioUrl={directAudioUrl}
          isPlaying={isPlaying}
          initialSeek={directHandoffTime}
          onEnded={handleDirectEnded}
          onError={handleDirectError}
          onTimeUpdate={handleDirectTimeUpdate}
          onAudioElement={handleAudioElement}
        />
      ) : (
        <div className="fixed opacity-0 pointer-events-none" style={{ width: '320px', height: '180px', bottom: '-300px', right: 0 }}>
          <YouTubePlayer
            videoId={currentVideoId || currentTrack?.youtubeId || ''}
            searchQuery={!currentVideoId && !currentTrack?.youtubeId && currentTrack ? `${currentTrack.artist} ${currentTrack.title}` : undefined}
            isPlaying={isPlaying}
            showVideo={false}
            playerRef={playerRef}
            onStateChange={handlePlayerStateChange}
            onError={handlePlayerError}
            onReady={() => {
              audioController.attachYTPlayer(playerRef.current);
              // direct→iframe failover: resume where the audio stream died
              if (iframeResumeAtRef.current > 1 && typeof playerRef.current?.seekTo === 'function') {
                playerRef.current.seekTo(iframeResumeAtRef.current, true);
                iframeResumeAtRef.current = 0;
              }
            }}
          />
        </div>
      )}

      {/* Playlist sheet — the phone's panel. Desktop docks the same panel
          in the workspace instead. */}
      {!isDesktop && (
        <MobilePlaylistSheet
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          {...panelProps}
        />
      )}
      </div>{/* end player column */}

      {(workspaceVisible || decksEngaged) && (
        <DesktopWorkspace
          panel={panelProps}
          mode={workspaceMode}
          onModeChange={setWorkspaceMode}
          library={verifiedTracks}
          resolveVideoId={resolveVideoIdForDeck}
          hidden={!workspaceVisible}
          onDecksEngagedChange={setDecksEngaged}
        />
      )}
    </div>
  );
}
