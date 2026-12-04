import { useEffect, useRef } from 'react';
import { Track } from '@/types/track';

interface UseMediaSessionArgs {
  track: Track | null | undefined;
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek?: (time: number) => void;
  /** Current playback position in seconds; with `durationSeconds` it drives the lock-screen scrubber. */
  positionSeconds?: number;
  /** Real duration of what is playing, in seconds. */
  durationSeconds?: number;
}

const ACTIONS: MediaSessionAction[] = ['play', 'pause', 'nexttrack', 'previoustrack', 'seekto'];

/** Absolute URL for a cover, or null for the generic placeholder / an unusable value. */
function artworkSrc(coverUrl: string | undefined): string | null {
  if (!coverUrl || coverUrl.includes('placeholder')) return null;
  try {
    return new URL(coverUrl, window.location.href).href;
  } catch {
    return null;
  }
}

/**
 * Media Session API: lock-screen / notification-shade metadata, artwork, and
 * transport controls. Most useful with the direct-audio (<audio>) path, where
 * the OS treats the app as a first-class audio player; harmless elsewhere.
 *
 * Guarantees: metadata is rebuilt only when id / title / artist / album / cover
 * change; action handlers are registered once and always call the latest
 * callbacks; position state is refreshed about once per second of playback.
 */
export function useMediaSession({
  track,
  isPlaying,
  onPlay,
  onPause,
  onNext,
  onPrev,
  onSeek,
  positionSeconds,
  durationSeconds,
}: UseMediaSessionArgs) {
  const id = track?.id;
  const title = track?.title;
  const artist = track?.artist;
  const album = track?.album;
  const coverUrl = track?.coverUrl;

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!id) {
      try { navigator.mediaSession.metadata = null; } catch { /* best-effort */ }
      return;
    }
    try {
      const src = artworkSrc(coverUrl);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title ?? '',
        artist: artist ?? '',
        album: album || '',
        // sizes/type are unknown for scraped covers (jpeg, svg, data: URLs), so none are claimed
        artwork: src ? [{ src }] : [],
      });
    } catch {
      // MediaMetadata not constructible (old WebKit) — metadata is best-effort
    }
  }, [id, title, artist, album, coverUrl]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);

  const callbacksRef = useRef({ onPlay, onPause, onNext, onPrev, onSeek });
  callbacksRef.current = { onPlay, onPause, onNext, onPrev, onSeek };

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const bind = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      // Individual actions can be unsupported per-browser — bind what we can
      try { ms.setActionHandler(action, handler); } catch { /* unsupported action */ }
    };
    bind('play', () => callbacksRef.current.onPlay());
    bind('pause', () => callbacksRef.current.onPause());
    bind('nexttrack', () => callbacksRef.current.onNext());
    bind('previoustrack', () => callbacksRef.current.onPrev());
    bind('seekto', (details) => {
      const seek = callbacksRef.current.onSeek;
      if (seek && details.seekTime != null) seek(details.seekTime);
    });
    return () => { ACTIONS.forEach((a) => bind(a, null)); };
  }, []);

  // Position moves by whole seconds here, so this runs about once a second.
  const wholeSecond = positionSeconds === undefined ? undefined : Math.floor(positionSeconds);
  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return;
    if (wholeSecond === undefined || durationSeconds === undefined) return;
    try {
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(wholeSecond)) {
        // Clears the scrubber when there is nothing valid to show.
        navigator.mediaSession.setPositionState();
        return;
      }
      navigator.mediaSession.setPositionState({
        duration: durationSeconds,
        position: Math.max(0, Math.min(wholeSecond, durationSeconds)),
        playbackRate: 1,
      });
    } catch {
      // Invalid values throw; the scrubber is best-effort
    }
  }, [wholeSecond, durationSeconds, id]);
}
