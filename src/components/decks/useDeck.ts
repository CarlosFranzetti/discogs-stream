import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '@/types/track';
import { loadYouTubeApi } from '@/lib/youtubeApi';

export type DeckId = 'A' | 'B';
export type DeckStatus =
  | 'empty'
  | 'resolving'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'error';

export interface DeckState {
  track: Track | null;
  videoId: string | null;
  status: DeckStatus;
  time: number;
  duration: number;
  cue: number;
  error: string | null;
}

export interface DeckApi {
  load: (track: Track) => Promise<void>;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (seconds: number) => void;
  nudge: (deltaSeconds: number) => void;
  setCue: () => void;
  jumpToCue: () => void;
  setVolume: (volume0to100: number) => void;
  eject: () => void;
  /** Attach to the element the hidden player is mounted in. */
  mountRef: (el: HTMLDivElement | null) => void;
}

/** The API object exists before its methods do, so every method is optional. */
interface PlayerMethods {
  cueVideoById?: (videoId: string) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  setVolume?: (volume: number) => void;
  unMute?: () => void;
  destroy?: () => void;
}

const EMPTY_STATE: DeckState = {
  track: null,
  videoId: null,
  status: 'empty',
  time: 0,
  duration: 0,
  cue: 0,
  error: null,
};

const NUDGE_INTERVAL_MS = 120;
const POLL_INTERVAL_MS = 100;

function errorMessage(code: number): string {
  if (code === 100 || code === 101 || code === 150) return 'This video cannot be played here';
  if (code === 2 || code === 5) return 'This video could not be loaded';
  return 'Playback error';
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** How many replacement videos a deck tries when one cannot be played. */
const MAX_ALTERNATES = 2;

export function useDeck(options: {
  /**
   * Finds a video for a track. `failedIds` lists videos this deck has already
   * found unplayable (embedding disabled, removed), so the resolver can offer
   * a different one.
   */
  resolveVideoId: (track: Track, failedIds: string[]) => Promise<string | null>;
}): [DeckState, DeckApi] {
  const [state, setState] = useState<DeckState>(EMPTY_STATE);
  const stateRef = useRef<DeckState>(EMPTY_STATE);
  const resolveRef = useRef(options.resolveVideoId);
  resolveRef.current = options.resolveVideoId;

  const mountElRef = useRef<HTMLDivElement | null>(null);
  const rawPlayerRef = useRef<YT.Player | null>(null);
  const readyPlayerRef = useRef<PlayerMethods | null>(null);
  const playerPromiseRef = useRef<Promise<PlayerMethods> | null>(null);
  const tokenRef = useRef(0);
  const failedIdsRef = useRef<string[]>([]);
  const cueRef = useRef<(track: Track, token: number) => Promise<void>>(async () => {});
  const volumeRef = useRef(100);
  const nudgeRef = useRef<{ pending: number; last: number; timer: ReturnType<typeof setTimeout> | null }>({
    pending: 0,
    last: 0,
    timer: null,
  });
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback((patch: Partial<DeckState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState(stateRef.current);
  }, []);

  /** Pull time/duration from the player into state. */
  const readNow = useCallback(() => {
    const p = readyPlayerRef.current;
    if (!p) return;
    const t = typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : NaN;
    const d = typeof p.getDuration === 'function' ? p.getDuration() : NaN;
    const patch: Partial<DeckState> = {};
    if (Number.isFinite(t) && Math.abs(t - stateRef.current.time) > 0.01) patch.time = t;
    if (Number.isFinite(d) && d > 0 && d !== stateRef.current.duration) patch.duration = d;
    if (patch.time !== undefined || patch.duration !== undefined) update(patch);
  }, [update]);

  const onPlayerState = useCallback(
    (code: number) => {
      const current = stateRef.current.status;
      if (current === 'empty' || current === 'resolving' || current === 'error') return;
      if (code === 1) update({ status: 'playing', error: null });
      else if (code === 2) update({ status: 'paused' });
      else if (code === 0) update({ status: 'ended' });
      else if (code === 5) update({ status: 'ready' });
      readNow();
    },
    [update, readNow],
  );

  const ensurePlayer = useCallback((yt: typeof YT): Promise<PlayerMethods> => {
    if (playerPromiseRef.current) return playerPromiseRef.current;
    const promise = new Promise<PlayerMethods>((resolve, reject) => {
      const host = mountElRef.current;
      if (!host) {
        reject(new Error('Deck mount element missing'));
        return;
      }
      const child = document.createElement('div');
      child.style.width = '100%';
      child.style.height = '100%';
      host.appendChild(child);
      rawPlayerRef.current = new yt.Player(child, {
        height: '100%',
        width: '100%',
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          rel: 0,
          showinfo: 0,
          iv_load_policy: 3,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            const p = event.target as unknown as PlayerMethods;
            if (typeof p.unMute === 'function') p.unMute();
            if (typeof p.setVolume === 'function') p.setVolume(volumeRef.current);
            readyPlayerRef.current = p;
            resolve(p);
          },
          onStateChange: (event) => onPlayerState(event.data),
          onError: (event) => {
            // Unplayable here (embedding disabled, removed, bad id): try a
            // different upload of the same track before giving up, the way
            // the single player does.
            const { track, videoId } = stateRef.current;
            if (track && videoId && failedIdsRef.current.length < MAX_ALTERNATES) {
              failedIdsRef.current = [...failedIdsRef.current, videoId];
              void cueRef.current(track, tokenRef.current);
              return;
            }
            update({ status: 'error', error: errorMessage(event.data) });
          },
        },
      });
    });
    playerPromiseRef.current = promise;
    promise.catch(() => {
      playerPromiseRef.current = null;
    });
    return promise;
  }, [onPlayerState, update]);

  /** Resolve a video for `track` (skipping ones already found unplayable) and cue it. */
  const cue = useCallback(
    async (track: Track, token: number) => {
      const failed = failedIdsRef.current;
      update({ status: 'resolving', error: null });

      let videoId: string | null = track.youtubeId && !failed.includes(track.youtubeId) ? track.youtubeId : null;
      if (!videoId) {
        try {
          videoId = await resolveRef.current(track, failed);
        } catch {
          videoId = null;
        }
      }
      if (token !== tokenRef.current) return;
      if (!videoId || failed.includes(videoId)) {
        update({
          status: 'error',
          error: failed.length > 0 ? 'No playable upload found for this track' : 'No stream found for this track',
        });
        return;
      }
      update({ videoId, status: 'loading' });

      try {
        const yt = await loadYouTubeApi();
        const player = await ensurePlayer(yt);
        if (token !== tokenRef.current) return;
        if (typeof player.setVolume === 'function') player.setVolume(volumeRef.current);
        if (typeof player.cueVideoById === 'function') player.cueVideoById(videoId);
        // Fallback in case the cued event never arrives (e.g. same video re-cued).
        setTimeout(() => {
          if (token === tokenRef.current && stateRef.current.status === 'loading') {
            update({ status: 'ready' });
            readNow();
          }
        }, 3000);
      } catch {
        if (token !== tokenRef.current) return;
        update({ status: 'error', error: 'Player failed to start' });
      }
    },
    [ensurePlayer, update, readNow],
  );
  cueRef.current = cue;

  const load = useCallback(
    async (track: Track) => {
      const token = ++tokenRef.current;
      failedIdsRef.current = [];
      const prev = readyPlayerRef.current;
      if (prev && typeof prev.pauseVideo === 'function') prev.pauseVideo();
      update({ ...EMPTY_STATE, track, status: 'resolving', duration: track.duration || 0 });
      await cue(track, token);
    },
    [cue, update],
  );

  const play = useCallback(() => {
    const p = readyPlayerRef.current;
    const s = stateRef.current.status;
    if (!p || s === 'empty' || s === 'resolving' || s === 'error') return;
    if (typeof p.playVideo === 'function') p.playVideo();
  }, []);

  const pause = useCallback(() => {
    const p = readyPlayerRef.current;
    if (p && typeof p.pauseVideo === 'function') p.pauseVideo();
  }, []);

  const toggle = useCallback(() => {
    if (stateRef.current.status === 'playing') pause();
    else play();
  }, [play, pause]);

  const seek = useCallback(
    (seconds: number) => {
      const p = readyPlayerRef.current;
      const s = stateRef.current.status;
      if (!p || s === 'empty' || s === 'resolving' || s === 'error' || !Number.isFinite(seconds)) return;
      const max = stateRef.current.duration > 0 ? stateRef.current.duration : Infinity;
      const target = clamp(seconds, 0, max);
      if (typeof p.seekTo === 'function') p.seekTo(target, true);
      // seekTo on a cued video starts playback; keep a paused deck paused.
      if (s !== 'playing' && typeof p.pauseVideo === 'function') p.pauseVideo();
      update({ time: target });
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(readNow, 250);
    },
    [update, readNow],
  );

  const nudge = useCallback(
    (deltaSeconds: number) => {
      const n = nudgeRef.current;
      n.pending += deltaSeconds;
      const flush = () => {
        n.timer = null;
        n.last = Date.now();
        const d = n.pending;
        n.pending = 0;
        if (d !== 0) seek(stateRef.current.time + d);
      };
      if (n.timer) return;
      const wait = NUDGE_INTERVAL_MS - (Date.now() - n.last);
      if (wait <= 0) flush();
      else n.timer = setTimeout(flush, wait);
    },
    [seek],
  );

  const setCue = useCallback(() => {
    update({ cue: stateRef.current.time });
  }, [update]);

  const jumpToCue = useCallback(() => {
    seek(stateRef.current.cue);
    if (stateRef.current.status === 'playing') {
      const p = readyPlayerRef.current;
      if (p && typeof p.playVideo === 'function') p.playVideo();
    }
  }, [seek]);

  const setVolume = useCallback((volume0to100: number) => {
    const v = Math.round(clamp(volume0to100, 0, 100));
    volumeRef.current = v;
    const p = readyPlayerRef.current;
    if (p && typeof p.setVolume === 'function') p.setVolume(v);
  }, []);

  const eject = useCallback(() => {
    tokenRef.current++;
    const n = nudgeRef.current;
    if (n.timer) clearTimeout(n.timer);
    n.timer = null;
    n.pending = 0;
    const p = readyPlayerRef.current;
    if (p && typeof p.stopVideo === 'function') p.stopVideo();
    update(EMPTY_STATE);
  }, [update]);

  const mountRef = useCallback((el: HTMLDivElement | null) => {
    mountElRef.current = el;
  }, []);

  const isPlaying = state.status === 'playing';
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(readNow, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [isPlaying, readNow]);

  const invalidate = useCallback(() => {
    tokenRef.current++;
  }, []);

  useEffect(() => {
    const nudgeState = nudgeRef.current;
    return () => {
      invalidate();
      if (nudgeState.timer) clearTimeout(nudgeState.timer);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      const raw = rawPlayerRef.current as unknown as PlayerMethods | null;
      if (raw && typeof raw.destroy === 'function') raw.destroy();
      rawPlayerRef.current = null;
      readyPlayerRef.current = null;
      playerPromiseRef.current = null;
    };
  }, [invalidate]);

  const api = useMemo<DeckApi>(
    () => ({ load, play, pause, toggle, seek, nudge, setCue, jumpToCue, setVolume, eject, mountRef }),
    [load, play, pause, toggle, seek, nudge, setCue, jumpToCue, setVolume, eject, mountRef],
  );

  return [state, api];
}
