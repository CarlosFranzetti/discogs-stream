import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '@/types/track';
import { loadYouTubeApi } from '@/lib/youtubeApi';
import { cuePressAction, planDeckError } from './deckLogic';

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
  bufferingPlay?: boolean;
  /** Only the provider's CUED event can confirm a staged source switch. */
  cueConfirmed?: boolean;
  speed?: { current?: number; available: number[] };
  track: Track | null;
  videoId: string | null;
  status: DeckStatus;
  time: number;
  duration: number;
  cue: number;
  error: string | null;
  /** True when the error is a player start-up failure that `retry` can recover from. */
  retryable: boolean;
}

export interface DeckApi {
  /** Loads a track. Does nothing while the deck is playing; check `canLoad` to tell the user why. */
  load: (track: Track) => Promise<void>;
  /** False while the deck is playing: a live deck is never cut by a load. */
  canLoad: () => boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (seconds: number) => void;
  nudge: (deltaSeconds: number) => void;
  /** CUE pressed: set the cue point, return to it, or start a preview (see `cuePressAction`). */
  cuePress: () => void;
  /** CUE released: ends a preview and returns to the cue point, paused. */
  cueRelease: () => void;
  /** Starts over after a player start-up failure. */
  retry: () => void;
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
  getPlaybackRate?: () => number;
  getAvailablePlaybackRates?: () => number[];
  getVideoUrl?: () => string;
  getDuration?: () => number;
  setVolume?: (volume: number) => void;
  unMute?: () => void;
  destroy?: () => void;
}

function matchesUpload(player: PlayerMethods | null, id: string): boolean {
  try {
    const url = player?.getVideoUrl?.();
    return !!url && new URL(url).searchParams.get('v') === id;
  } catch {
    return false;
  }
}

const EMPTY_STATE: DeckState = {
  speed: undefined,
  track: null,
  videoId: null,
  status: 'empty',
  time: 0,
  duration: 0,
  cue: 0,
  error: null,
  retryable: false,
};

const NUDGE_INTERVAL_MS = 120;
const POLL_INTERVAL_MS = 100;
const PLAYER_TIMEOUT_MS = 10_000;
const PAUSED_SEEK_GUARD_MS = 1000;
const DURATION_RETRY_MS = 300;
const DURATION_RETRIES = 10;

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
}) {
  const [state, setState] = useState<DeckState>(EMPTY_STATE);
  const stateRef = useRef<DeckState>(EMPTY_STATE);
  const resolveRef = useRef(options.resolveVideoId);
  resolveRef.current = options.resolveVideoId;

  const mountElRef = useRef<HTMLDivElement | null>(null);
  const rawPlayerRef = useRef<YT.Player | null>(null);
  const readyPlayerRef = useRef<PlayerMethods | null>(null);
  const playerPromiseRef = useRef<Promise<PlayerMethods> | null>(null);
  const playerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenRef = useRef(0);
  const failedIdsRef = useRef<string[]>([]);
  /** The video this deck last told the player to cue; errors are only trusted for it. */
  const cuedIdRef = useRef<string | null>(null);
  const retriedIdRef = useRef<string | null>(null);
  /** True while a CUE hold is previewing from the cue point. */
  const previewRef = useRef(false);
  // An iframe can deliver PLAYING after cancellation, even after PAUSED.
  // Only a new deliberate start on this deck should release the stop.
  const holdPauseRef = useRef(false);
  /** True while a paused deck is seeking, so the player's transient "playing" event is not shown. */
  const pausedSeekRef = useRef(false);
  const cueRef = useRef<(track: Track, token: number) => Promise<void>>(async () => {});
  const volumeRef = useRef(100);
  const nudgeRef = useRef<{ pending: number; last: number; timer: ReturnType<typeof setTimeout> | null }>({
    pending: 0,
    last: 0,
    timer: null,
  });
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());

  /** A timer that is dropped when the deck loads another track, ejects or unmounts. */
  const later = useCallback((fn: () => void, ms: number) => {
    const timers = watchTimersRef.current;
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }, []);

  const clearWatch = useCallback(() => {
    watchTimersRef.current.forEach((id) => clearTimeout(id));
    watchTimersRef.current.clear();
  }, []);

  const clearNudge = useCallback(() => {
    const n = nudgeRef.current;
    if (n.timer) clearTimeout(n.timer);
    n.timer = null;
    n.pending = 0;
  }, []);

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

  /** The player's own playhead, falling back to the last polled time. */
  const freshTime = useCallback((): number => {
    const p = readyPlayerRef.current;
    const t = p && typeof p.getCurrentTime === 'function' ? p.getCurrentTime() : NaN;
    return Number.isFinite(t) ? t : stateRef.current.time;
  }, []);

  // Play was pressed and the player has not answered yet. The deck counts as
  // live for that moment, so a load cannot land between the press and the
  // sound. It lapses by itself if the player never answers.
  const bufferingPreview = useRef(false);
  const playRequestedRef = useRef(false);
  const playRequestTimerRef = useRef<number | null>(null);
  const stopRequestTimer = useCallback(() => {
    if (playRequestTimerRef.current) window.clearTimeout(playRequestTimerRef.current);
    playRequestTimerRef.current = null;
  }, []);
  useEffect(() => stopRequestTimer, [stopRequestTimer]);
  const clearPlayRequest = useCallback(() => {
    stopRequestTimer();
    playRequestedRef.current = false;
    bufferingPreview.current = false;
    if (stateRef.current.bufferingPlay) update({ bufferingPlay: false });
  }, [stopRequestTimer, update]);

  // Rate metadata is optional and belongs only to the current upload.
  const readSpeed = useCallback((): DeckState['speed'] => {
    const player = readyPlayerRef.current;
    const id = stateRef.current.videoId;
    if (!player || !id || id !== cuedIdRef.current) return;
    if (!matchesUpload(player, id)) return;
    // Either provider method can be unavailable independently.
    let current: number | undefined;
    let available: number[] = [];
    try {
      const rate = player.getPlaybackRate?.();
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) current = rate;
    } catch { /* No confirmed current speed. */ }
    try {
      const rates = player.getAvailablePlaybackRates?.();
      if (Array.isArray(rates)) available = rates.filter(n => Number.isFinite(n) && n > 0);
    } catch { /* Keep the confirmed current speed. */ }
    if (current !== undefined || available.length) return { current, available };
  }, []);

  /** Moves the playhead and leaves the deck paused (pausing first if it is live, so nothing plays from the old spot). */
  const pauseAt = useCallback(
    (target: number) => {
      const p = readyPlayerRef.current;
      if (!p) return;
      const wasPlaying = stateRef.current.status === 'playing';
      pausedSeekRef.current = true;
      later(() => {
        pausedSeekRef.current = false;
      }, PAUSED_SEEK_GUARD_MS);
      if (wasPlaying && typeof p.pauseVideo === 'function') p.pauseVideo();
      if (typeof p.seekTo === 'function') p.seekTo(target, true);
      if (!wasPlaying && typeof p.pauseVideo === 'function') p.pauseVideo();
      update({ time: target });
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(readNow, 250);
    },
    [update, readNow, later],
  );

  const onPlayerState = useCallback(
    (code: number) => {
      const current = stateRef.current.status;
      if (code === 1 && holdPauseRef.current) {
        readyPlayerRef.current?.pauseVideo?.();
        return;
      }
      if (current === 'empty' || current === 'resolving' || current === 'error') return;
      // A previous source can finish pausing while the new one loads.
      if (current === 'loading' && (code === 2 || code === 0)) return;
      if (code === 3 && playRequestedRef.current) {
        // Buffering is an answer. Keep the guard until playback, cancellation or failure.
        stopRequestTimer();
        update({ bufferingPlay: true, error: null });
      } else if (code === 3 && previewRef.current) {
        bufferingPreview.current = true;
      } else if (code === 1) {
        if (current === 'loading') {
          const id = stateRef.current.videoId;
          if (!id || id !== cuedIdRef.current || !matchesUpload(readyPlayerRef.current, id)) {
            readyPlayerRef.current?.pauseVideo?.();
            return;
          }
        }
        clearPlayRequest();
        if (!pausedSeekRef.current) update({ status: 'playing', error: null, speed: readSpeed() });
      } else if (code === 2) {
        clearPlayRequest();
        pausedSeekRef.current = false;
        update({ status: 'paused' });
      } else if (code === 0) {
        clearPlayRequest();
        pausedSeekRef.current = false;
        clearNudge();
        if (previewRef.current) {
          // ENDED is no longer playing. Pause after seeking and suppress late starts.
          previewRef.current = false;
          holdPauseRef.current = true;
          update({ status: 'paused' });
          pauseAt(stateRef.current.cue);
          return;
        }
        update({ status: 'ended' });
      } else if (code === 5) {
        // A reused iframe can deliver CUED after another selection or Play.
        const id = stateRef.current.videoId;
        if (!id || id !== cuedIdRef.current || playRequestedRef.current || previewRef.current ||
            (current !== 'loading' && current !== 'ready')) return;
        if (!matchesUpload(readyPlayerRef.current, id)) return;
        update({ status: 'ready', cueConfirmed: true, speed: readSpeed() });
      }
      readNow();
    },
    [update, readNow, clearPlayRequest, readSpeed, stopRequestTimer, clearNudge, pauseAt],
  );

  const clearPlayerTimeout = useCallback(() => {
    if (playerTimeoutRef.current) clearTimeout(playerTimeoutRef.current);
    playerTimeoutRef.current = null;
  }, []);

  // A re-cue can omit CUED. Only arm this after onReady and a cue command.
  // Fallback readiness never confirms a staged source replacement.
  const cueAttempt = useRef(0);
  const watchCue = useCallback((videoId: string, token: number) => {
    const attempt = ++cueAttempt.current;
    later(() => {
      if (attempt !== cueAttempt.current) return;
      const state = stateRef.current;
      if (token !== tokenRef.current || state.status !== 'loading' ||
          state.videoId !== videoId || cuedIdRef.current !== videoId) return;
      if (!matchesUpload(readyPlayerRef.current, videoId)) {
        update({ status: 'error', retryable: true, error: 'Could not confirm this video.' });
        return;
      }
      update({ status: 'ready', speed: readSpeed() });
      readNow();
    }, 3000);
  }, [later, readNow, readSpeed, update]);

  const ensurePlayer = useCallback(
    (yt: typeof YT): Promise<PlayerMethods> => {
      if (playerPromiseRef.current) return playerPromiseRef.current;
      let child: HTMLDivElement | null = null;
      let settled = false;
      const promise = new Promise<PlayerMethods>((resolve, reject) => {
        const host = mountElRef.current;
        if (!host) {
          reject(new Error('Deck mount element missing'));
          return;
        }
        child = document.createElement('div');
        child.style.width = '100%';
        child.style.height = '100%';
        host.appendChild(child);
        playerTimeoutRef.current = setTimeout(() => reject(new Error('Player timed out')), PLAYER_TIMEOUT_MS);
        // This event carries a player target, but no error code or video ID.
        const onAutoplayBlocked = (event: { target: unknown }) => {
          const player = readyPlayerRef.current;
          const state = stateRef.current;
          if (!player || event.target !== player || state.status === 'playing' ||
              !state.videoId || state.videoId !== cuedIdRef.current ||
              (!playRequestedRef.current && !previewRef.current)) return;
          holdPauseRef.current = true;
          clearPlayRequest();
          previewRef.current = false;
          update({ error: 'Playback blocked. Press Play to retry.' });
        };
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
            ...{ onAutoplayBlocked },
            onReady: (event) => {
              if (settled) return;
              const p = event.target as unknown as PlayerMethods;
              if (typeof p.unMute === 'function') p.unMute();
              if (typeof p.setVolume === 'function') p.setVolume(volumeRef.current);
              readyPlayerRef.current = p;
              resolve(p);
            },
            onPlaybackRateChange: () => {
              const { status } = stateRef.current;
              if (status === 'playing' || status === 'paused' || status === 'ready')
                update({ speed: readSpeed() });
            },
            onStateChange: (event) => onPlayerState(event.data),
            onError: (event) => {
              const s = stateRef.current;
              const plan = planDeckError({
                code: event.data,
                status: s.status,
                videoId: s.videoId,
                cuedId: cuedIdRef.current,
                fallbacksUsed: failedIdsRef.current.length,
                maxFallbacks: MAX_ALTERNATES,
                retriedSameId: retriedIdRef.current === s.videoId,
              });
              if (plan === 'ignore' || !s.videoId) return;
              previewRef.current = false;
              clearPlayRequest();
              if (plan === 'retry-same') {
                retriedIdRef.current = s.videoId;
                const p = readyPlayerRef.current;
                if (p && typeof p.cueVideoById === 'function') {
                  update({ status: 'loading', cueConfirmed: false, speed: undefined });
                  p.cueVideoById(s.videoId);
                  watchCue(s.videoId, tokenRef.current);
                  return;
                }
              } else if (plan === 'fallback' && s.track) {
                // Unplayable here (embedding disabled, removed): try a
                // different upload of the same track before giving up.
                failedIdsRef.current = [...failedIdsRef.current, s.videoId];
                void cueRef.current(s.track, tokenRef.current);
                return;
              }
              update({ status: 'error', speed: undefined, error: errorMessage(event.data) });
            },
          },
        });
      });
      playerPromiseRef.current = promise;
      const settle = () => {
        settled = true;
        clearPlayerTimeout();
      };
      promise.then(settle, () => {
        settle();
        // A failed player is thrown away whole so the next load builds a new one.
        if (playerPromiseRef.current !== promise) return;
        const raw = rawPlayerRef.current as unknown as PlayerMethods | null;
        if (raw && typeof raw.destroy === 'function') raw.destroy();
        (child as HTMLDivElement | null)?.remove();
        rawPlayerRef.current = null;
        readyPlayerRef.current = null;
        playerPromiseRef.current = null;
      });
      return promise;
    },
    [onPlayerState, update, clearPlayerTimeout, readSpeed, clearPlayRequest, watchCue],
  );

  /** Resolve a video for `track` (skipping ones already found unplayable) and cue it. */
  const cue = useCallback(
    async (track: Track, token: number) => {
      const failed = failedIdsRef.current;
      update({ status: 'resolving', speed: undefined, error: null, retryable: false });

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
      update({ videoId, status: 'loading', cueConfirmed: false, speed: undefined });

      try {
        const yt = await loadYouTubeApi();
        const player = await ensurePlayer(yt);
        if (token !== tokenRef.current) return;
        if (typeof player.setVolume === 'function') player.setVolume(volumeRef.current);
        cuedIdRef.current = videoId;
        if (typeof player.cueVideoById !== 'function') throw new Error('Cannot cue video');
        clearWatch();
        player.cueVideoById(videoId);
        watchCue(videoId, token);
        // The real duration is only known once the player has the video.
        const pollDuration = (n: number) => {
          if (token !== tokenRef.current) return;
          readNow();
          if (stateRef.current.duration > 0 || n >= DURATION_RETRIES) return;
          later(() => pollDuration(n + 1), DURATION_RETRY_MS);
        };
        later(() => pollDuration(0), DURATION_RETRY_MS);
      } catch {
        if (token !== tokenRef.current) return;
        update({ status: 'error', error: 'Player failed to start', retryable: true });
      }
    },
    [ensurePlayer, update, readNow, later, clearWatch, watchCue],
  );
  cueRef.current = cue;

  // A held CUE can start sounding before the iframe reports PLAYING.
  const canLoad = useCallback(() =>
    stateRef.current.status !== 'playing' && !playRequestedRef.current && !previewRef.current, []);

  const load = useCallback(
    async (track: Track) => {
      if (!canLoad()) return;
      const token = ++tokenRef.current;
      failedIdsRef.current = [];
      cuedIdRef.current = null;
      retriedIdRef.current = null;
      previewRef.current = false;
      pausedSeekRef.current = false;
      clearWatch();
      clearNudge();
      const prev = readyPlayerRef.current;
      if (prev && typeof prev.pauseVideo === 'function') prev.pauseVideo();
      update({ ...EMPTY_STATE, track, status: 'resolving' });
      await cue(track, token);
    },
    [cue, update, clearWatch, clearNudge, canLoad],
  );

  const retry = useCallback(() => {
    const { track, status, retryable } = stateRef.current;
    if (!track || status !== 'error' || !retryable) return;
    const token = ++tokenRef.current;
    clearWatch();
    void cue(track, token);
  }, [cue, clearWatch]);

  const play = useCallback(() => {
    const p = readyPlayerRef.current;
    const s = stateRef.current.status;
    if (!p || s === 'empty' || s === 'resolving' || s === 'loading' || s === 'error') return;
    clearNudge();
    holdPauseRef.current = false;
    // Latch an already buffering preview without issuing another play command.
    if (previewRef.current && bufferingPreview.current) {
      previewRef.current = false;
      bufferingPreview.current = false;
      playRequestedRef.current = true;
      stopRequestTimer();
      update({ bufferingPlay: true, error: null });
      return;
    }
    previewRef.current = false;
    pausedSeekRef.current = false;
    if (typeof p.playVideo === 'function') {
      clearPlayRequest();
      if (s !== 'playing') {
        playRequestedRef.current = true;
        update({ bufferingPlay: true, error: null });
        playRequestTimerRef.current = window.setTimeout(() => {
          if (!playRequestedRef.current || readyPlayerRef.current !== p) return;
          holdPauseRef.current = true;
          clearPlayRequest();
          update({ error: 'No response. Press Play to retry.' });
          p.pauseVideo?.();
        }, 4000);
      }
      p.playVideo();
    }
  }, [clearPlayRequest, stopRequestTimer, update, clearNudge]);

  const pause = useCallback(() => {
    holdPauseRef.current = true;
    clearNudge();
    previewRef.current = false;
    clearPlayRequest();
    const p = readyPlayerRef.current;
    if (p && typeof p.pauseVideo === 'function') p.pauseVideo();
  }, [clearPlayRequest, clearNudge]);

  const toggle = useCallback(() => {
    // During a CUE hold the deck is sounding but not latched: Play latches it.
    if (previewRef.current) { play(); return; }
    if (stateRef.current.status === 'playing' || stateRef.current.bufferingPlay) pause();
    else play();
  }, [play, pause]);

  // A seek before PLAYING would take the paused path and cancel startup.
  const startingPlayback = useCallback(() =>
    playRequestedRef.current || (previewRef.current && stateRef.current.status !== 'playing'), []);

  const seek = useCallback(
    (seconds: number) => {
      const p = readyPlayerRef.current;
      const s = stateRef.current.status;
      if (!p || s === 'empty' || s === 'resolving' || s === 'loading' || s === 'error' || !Number.isFinite(seconds) || startingPlayback()) return;
      // A later timeline jump supersedes any queued relative movement.
      clearNudge();
      const max = stateRef.current.duration > 0 ? stateRef.current.duration : Infinity;
      const target = clamp(seconds, 0, max);
      if (s !== 'playing') {
        // seekTo on a cued video starts playback; keep a paused deck paused.
        pauseAt(target);
        return;
      }
      if (typeof p.seekTo === 'function') p.seekTo(target, true);
      update({ time: target });
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(readNow, 250);
    },
    [update, readNow, pauseAt, clearNudge, startingPlayback],
  );

  const nudge = useCallback(
    (deltaSeconds: number) => {
      if (stateRef.current.status === 'loading' || startingPlayback()) return;
      const n = nudgeRef.current;
      n.pending += deltaSeconds;
      const flush = () => {
        n.timer = null;
        n.last = Date.now();
        const d = n.pending;
        n.pending = 0;
        // From the player's own playhead: the polled time can be 100 ms old.
        if (d !== 0) seek(freshTime() + d);
      };
      if (n.timer) return;
      const wait = NUDGE_INTERVAL_MS - (Date.now() - n.last);
      if (wait <= 0) flush();
      else n.timer = setTimeout(flush, wait);
    },
    [seek, freshTime, startingPlayback],
  );

  const cuePress = useCallback(() => {
    if (stateRef.current.status === 'loading' || previewRef.current || playRequestedRef.current) return;
    const s = stateRef.current;
    clearNudge();
    const t = freshTime();
    const action = cuePressAction(s.status, t, s.cue);
    if (action === 'return') {
      pauseAt(s.cue);
    } else if (action === 'set') {
      update({ cue: t, time: t });
    } else if (action === 'preview') {
      const p = readyPlayerRef.current;
      if (p && typeof p.playVideo === 'function') {
        holdPauseRef.current = false;
        previewRef.current = true;
        pausedSeekRef.current = false;
        p.playVideo();
      }
    }
  }, [freshTime, pauseAt, update, clearNudge]);

  const cueRelease = useCallback(() => {
    if (!previewRef.current) return;
    holdPauseRef.current = true;
    previewRef.current = false;
    bufferingPreview.current = false;
    clearNudge();
    pauseAt(stateRef.current.cue);
  }, [pauseAt, clearNudge]);

  const setVolume = useCallback((volume0to100: number) => {
    if (!Number.isFinite(volume0to100)) return;
    const v = Math.round(clamp(volume0to100, 0, 100));
    volumeRef.current = v;
    const p = readyPlayerRef.current;
    if (p && typeof p.setVolume === 'function') p.setVolume(v);
  }, []);

  const eject = useCallback(() => {
    // A live deck is paused first; eject never cuts it.
    if (!canLoad()) return;
    tokenRef.current++;
    cuedIdRef.current = null;
    previewRef.current = false;
    pausedSeekRef.current = false;
    clearWatch();
    clearNudge();
    const p = readyPlayerRef.current;
    if (p && typeof p.stopVideo === 'function') p.stopVideo();
    update(EMPTY_STATE);
  }, [update, clearWatch, clearNudge, canLoad]);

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
    const watchTimers = watchTimersRef.current;
    return () => {
      invalidate();
      if (nudgeState.timer) clearTimeout(nudgeState.timer);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      watchTimers.forEach((id) => clearTimeout(id));
      watchTimers.clear();
      clearPlayerTimeout();
      const raw = rawPlayerRef.current as unknown as PlayerMethods | null;
      if (raw && typeof raw.destroy === 'function') raw.destroy();
      rawPlayerRef.current = null;
      readyPlayerRef.current = null;
      playerPromiseRef.current = null;
    };
  }, [clearPlayerTimeout, invalidate]);

  const api = useMemo<DeckApi>(
    () => ({
      load,
      canLoad,
      play,
      pause,
      toggle,
      seek,
      nudge,
      cuePress,
      cueRelease,
      retry,
      setVolume,
      eject,
      mountRef,
    }),
    [load, canLoad, play, pause, toggle, seek, nudge, cuePress, cueRelease, retry, setVolume, eject, mountRef],
  );

  // Hybrid file validation needs the latest selection even before React renders.
  const replacement = useMemo(() => ({
    hasTrack: () => !!stateRef.current.track && stateRef.current.status !== 'error',
    report: (error: string) => {
      if (canLoad() && stateRef.current.status !== 'error') update({ error });
    },
  }), [canLoad, update]);

  return [state, api, replacement] as const;
}
