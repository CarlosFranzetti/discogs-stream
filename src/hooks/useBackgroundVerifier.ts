import { useEffect, useRef, useState, useCallback } from 'react';
import { Track } from '@/types/track';

type SearchOptions = { force?: boolean; maxResults?: number };
type SearchResult = { videoId: string; outcome: 'found' | 'none' | 'error' };

interface UseBackgroundVerifierProps {
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  searchForVideo: (track: Track, options?: SearchOptions) => Promise<string>;
  /** When given, an `error` outcome leaves the track's status alone and is retried later. */
  searchForVideoDetailed?: (track: Track, options?: SearchOptions) => Promise<SearchResult>;
  resolveMediaForTrack?: (track: Track) => Promise<{
    provider: 'youtube' | 'bandcamp' | null;
    youtubeId?: string;
    youtubeCandidates?: string[];
    bandcampEmbedSrc?: string;
    coverUrl?: string;
    coverUrls?: string[];
  }>;
  /** Legacy whole-track write. Not used when `patchTrack` is given. */
  updateTrack: (track: Track) => void;
  /** Reports only the fields the verifier determined. */
  patchTrack?: (trackId: string, patch: Partial<Track>) => void;
}

/** Tracks the verifier could not resolve are tried at most this often per session. */
const MAX_ATTEMPTS = 3;
/** Wait after attempt n (1-based) before attempt n+1. */
const RETRY_DELAYS_MS = [60_000, 300_000, 1_200_000];
const POLL_MS = 3000;
const POST_PROCESS_MS = 500;

interface RetryState {
  /** Searches that answered "nothing found"; these are what MAX_ATTEMPTS limits. */
  attempts: number;
  /** Searches that could not be reached; they wait longer each time but do not use up the tries. */
  errors: number;
  nextTryAt: number;
  lastOutcome: 'none' | 'error';
}

const isPlaceholderCover = (url?: string) => !url || url.includes('placeholder');
const needsWork = (t: Track) => !t.youtubeId || isPlaceholderCover(t.coverUrl);

export function useBackgroundVerifier({
  tracks,
  currentTrack,
  isPlaying: _isPlaying,
  searchForVideo,
  searchForVideoDetailed,
  resolveMediaForTrack,
  updateTrack,
  patchTrack,
}: UseBackgroundVerifierProps) {
  const [isVerifying, setIsVerifying] = useState(false);
  const [progress, setProgress] = useState({ verified: 0, total: 0 });
  const verifiedIds = useRef<Set<string>>(new Set());
  const retryState = useRef<Map<string, RetryState>>(new Map());
  const processingRef = useRef(false);
  const processNextRef = useRef<(() => Promise<void>) | null>(null);

  // Everything the loop reads comes through refs, so the timers below live for
  // the whole mount instead of being rebuilt whenever `tracks` changes identity.
  const tracksRef = useRef(tracks);
  const currentRef = useRef(currentTrack);
  const fnsRef = useRef({ searchForVideo, searchForVideoDetailed, resolveMediaForTrack, updateTrack, patchTrack });
  tracksRef.current = tracks;
  currentRef.current = currentTrack;
  fnsRef.current = { searchForVideo, searchForVideoDetailed, resolveMediaForTrack, updateTrack, patchTrack };

  useEffect(() => {
    setProgress(prev => (prev.total === tracks.length ? prev : { ...prev, total: tracks.length }));
  }, [tracks.length]);

  useEffect(() => {
    let disposed = false;
    let selfTimeoutId: ReturnType<typeof setTimeout> | undefined;

    // Queue:
    // 1. current track (only while it has no video; otherwise the player owns it)
    // 2. next 3 tracks
    // 3. pending tracks
    // 4. non_working tracks (retry transient failures, with backoff)
    const getNext = (): Track | null => {
      const list = tracksRef.current;
      if (list.length === 0) return null;
      const current = currentRef.current;
      const now = Date.now();

      const eligible = (track: Track | undefined): track is Track => {
        if (!track || verifiedIds.current.has(track.id)) return false;
        if (!needsWork(track) || (current && track.id === current.id && track.youtubeId)) {
          if (!needsWork(track)) verifiedIds.current.add(track.id);
          return false;
        }
        const st = retryState.current.get(track.id);
        if (st && (st.attempts >= MAX_ATTEMPTS || now < st.nextTryAt)) return false;
        return true;
      };

      const latestCurrent = current ? list.find(t => t.id === current.id) ?? current : null;
      if (latestCurrent && eligible(latestCurrent)) return latestCurrent;

      const currentIndex = current ? Math.max(0, list.findIndex(t => t.id === current.id)) : 0;

      for (let i = 1; i <= 3; i++) {
        const track = list[(currentIndex + i) % list.length];
        if (eligible(track)) return track;
      }

      for (let i = 0; i < list.length; i++) {
        const track = list[(currentIndex + 4 + i) % list.length];
        if (track && track.workingStatus !== 'non_working' && eligible(track)) return track;
      }

      for (let i = 0; i < list.length; i++) {
        const track = list[(currentIndex + 4 + i) % list.length];
        if (track && track.workingStatus === 'non_working' && eligible(track)) return track;
      }

      return null;
    };

    const recordMiss = (id: string, outcome: 'none' | 'error') => {
      const prev = retryState.current.get(id);
      const attempts = (prev?.attempts ?? 0) + (outcome === 'none' ? 1 : 0);
      const errors = (prev?.errors ?? 0) + (outcome === 'error' ? 1 : 0);
      const step = outcome === 'none' ? attempts : errors;
      retryState.current.set(id, {
        attempts,
        errors,
        nextTryAt: Date.now() + RETRY_DELAYS_MS[Math.min(step, RETRY_DELAYS_MS.length) - 1],
        lastOutcome: outcome,
      });
    };

    const writePatch = (id: string, patch: Partial<Track>) => {
      if (Object.keys(patch).length === 0) return;
      const { patchTrack: patchFn, updateTrack: updateFn } = fnsRef.current;
      if (patchFn) {
        patchFn(id, patch);
        return;
      }
      // Legacy whole-track write: merge onto the newest copy, not a pre-await snapshot.
      const latest = tracksRef.current.find(t => t.id === id);
      if (latest) updateFn({ ...latest, ...patch });
    };

    const processNext = async () => {
      if (disposed || processingRef.current) return;

      const track = getNext();
      if (!track) {
        setIsVerifying(false);
        return;
      }

      setIsVerifying(true);
      processingRef.current = true;

      try {
        const { resolveMediaForTrack: resolveMedia, searchForVideo: search, searchForVideoDetailed: searchDetailed } = fnsRef.current;
        const patch: Partial<Track> = {};
        let videoId = track.youtubeId || '';
        let outcome: SearchResult['outcome'] = videoId ? 'found' : 'none';
        let failed = false;

        // 1. Cheap resolution first (Discogs metadata / DB cache)
        if (resolveMedia) {
          try {
            const media = await resolveMedia(track);
            if (media.provider === 'youtube' && media.youtubeId && !videoId) {
              videoId = media.youtubeId;
            }
            if (media.provider === 'youtube' && media.youtubeCandidates?.length) {
              patch.youtubeCandidates = media.youtubeCandidates;
            }
            if (media.coverUrl && isPlaceholderCover(track.coverUrl)) patch.coverUrl = media.coverUrl;
            if (media.coverUrls?.length) patch.coverUrls = media.coverUrls;
          } catch {
            failed = true;
          }
        }

        // 2. Search chain. Forced (cache-bypassing) only when the previous
        // attempt for this track came back "none"; the first look never forces.
        if (!videoId && !failed) {
          const force = retryState.current.get(track.id)?.lastOutcome === 'none';
          const options = { force, maxResults: force ? 8 : 5 };
          try {
            if (searchDetailed) {
              const res = await searchDetailed(track, options);
              videoId = res.videoId;
              outcome = res.videoId ? 'found' : res.outcome;
            } else {
              videoId = await search(track, options);
              outcome = videoId ? 'found' : 'none';
            }
          } catch {
            outcome = 'error';
          }
        }

        // Decide against the newest copy of the track: the player may have
        // resolved it while we were waiting.
        const latest = tracksRef.current.find(t => t.id === track.id);
        if (latest) {
          if (videoId) {
            if (!latest.youtubeId) patch.youtubeId = videoId;
            if ((!latest.youtubeId || latest.youtubeId === videoId) && latest.workingStatus !== 'working') {
              patch.workingStatus = 'working';
            }
          } else if (outcome === 'none' && !failed && !latest.youtubeId && latest.workingStatus !== 'non_working') {
            patch.workingStatus = 'non_working';
          }
          if (latest.coverUrl && !isPlaceholderCover(latest.coverUrl)) delete patch.coverUrl;
          writePatch(track.id, patch);
        }

        if (videoId || (latest && latest.youtubeId)) {
          verifiedIds.current.add(track.id);
          retryState.current.delete(track.id);
        } else {
          recordMiss(track.id, failed || outcome === 'error' ? 'error' : 'none');
        }
        setProgress(prev => ({ ...prev, verified: prev.verified + 1 }));
      } catch {
        recordMiss(track.id, 'error');
      } finally {
        processingRef.current = false;
        if (!disposed) {
          if (selfTimeoutId) clearTimeout(selfTimeoutId);
          selfTimeoutId = setTimeout(processNext, POST_PROCESS_MS);
        }
      }
    };

    processNextRef.current = processNext;

    const intervalId = setInterval(() => {
      if (!processingRef.current) processNext();
    }, POLL_MS);

    return () => {
      disposed = true;
      processNextRef.current = null;
      clearInterval(intervalId);
      if (selfTimeoutId) clearTimeout(selfTimeoutId);
    };
  }, []);

  // Allows callers to force immediate processing (e.g. right after a CSV import)
  const triggerImmediate = useCallback(() => {
    if (processNextRef.current && !processingRef.current) {
      processNextRef.current();
    }
  }, []);

  return { isVerifying, progress, triggerImmediate };
}
