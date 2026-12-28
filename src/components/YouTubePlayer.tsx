import { VideoVisibility, canStartVideo, reconcileVideoPlay, requestVideoPlay, setVideoVisibility } from '@/lib/videoVisibility';
import React, { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { loadYouTubeApi } from '@/lib/youtubeApi';

interface YouTubePlayerProps {
  videoId: string;
  searchQuery?: string;
  isPlaying: boolean;
  showVideo: boolean;
  playerRef: MutableRefObject<YT.Player | null>;
  onStateChange: (state: number) => void;
  onError?: (code: number) => void;
  onReady: () => void;
}

export function YouTubePlayer({
  videoId,
  searchQuery,
  isPlaying,
  showVideo,
  playerRef,
  onStateChange,
  onError,
  onReady,
}: YouTubePlayerProps) {
  const visible = React.useContext(VideoVisibility);
  const visibilityRef = useRef(visible);
  React.useLayoutEffect(() => {
    visibilityRef.current = visible;
    if (playerRef.current) setVideoVisibility(playerRef.current, visible);
  }, [visible, playerRef]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [currentVideoId, setCurrentVideoId] = useState(videoId);
  const [ready, setReady] = useState(false);
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);

  // The YT event handlers are wired once; they call through this ref so they
  // always run the callbacks of the latest render.
  const callbacksRef = useRef({ onReady, onStateChange, onError });
  callbacksRef.current = { onReady, onStateChange, onError };

  // Latest non-empty id the parent asked for, and the id the iframe actually
  // holds. A request that arrives before the player is ready is picked up by
  // onReady, so it is never dropped.
  const latestIdRef = useRef(videoId);
  if (videoId) latestIdRef.current = videoId;
  const loadedIdRef = useRef('');

  const effectiveVideoId = videoId || currentVideoId;

  useEffect(() => {
    let cancelled = false;
    let created = false;
    let myPlayer: YT.Player | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const createPlayer = () => {
      if (cancelled || created || !containerRef.current || !window.YT?.Player) return false;
      created = true;

      const initialId = latestIdRef.current;
      loadedIdRef.current = initialId;

      const playerOptions: YT.PlayerOptions = {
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
            if (cancelled) return;
            const target = event.target;
            if (typeof target.unMute === 'function') {
              target.unMute();
              target.setVolume(100);
            }
            callbacksRef.current.onReady();
            const wanted = latestIdRef.current;
            if (wanted && wanted !== loadedIdRef.current && canStartVideo(target) && typeof target.loadVideoById === 'function') {
              loadedIdRef.current = wanted;
              if (!isPlayingRef.current && typeof target.cueVideoById === 'function') target.cueVideoById(wanted);
              else target.loadVideoById(wanted);
              setCurrentVideoId(wanted);
            }
            if (isPlayingRef.current && wanted && typeof target.playVideo === 'function') {
              requestVideoPlay(target);
            }
            setReady(true);
          },
          onStateChange: (event) => { callbacksRef.current.onStateChange(event.data); },
          onError: (event) => { callbacksRef.current.onError?.(event.data); },
        },
      };

      if (initialId) playerOptions.videoId = initialId;
      myPlayer = new window.YT.Player(containerRef.current, playerOptions);
      setVideoVisibility(myPlayer, visibilityRef.current);
      playerRef.current = myPlayer;
      return true;
    };

    const start = () => {
      loadYouTubeApi().then(
        () => {
          if (cancelled || created) return;
          // The loader can resolve with the bootstrap object before the widget
          // script has defined `Player`; treat that like a failed attempt.
          if (!createPlayer()) scheduleRetry();
        },
        () => { if (!cancelled && !created) scheduleRetry(); },
      );
    };

    const scheduleRetry = () => {
      if (cancelled || created) return;
      const delay = Math.min(1000 * 2 ** attempt, 15000);
      attempt += 1;
      retryTimer = setTimeout(start, delay);
    };

    start();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (myPlayer) {
        if (typeof myPlayer.destroy === 'function') myPlayer.destroy();
        // Another instance may already own the shared ref; only clear our own.
        if (playerRef.current === myPlayer) playerRef.current = null;
      }
      loadedIdRef.current = '';
      setReady(false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load a new id once the player can take it. Never reloads the id the
  // iframe already holds. An empty id means "nothing should be sounding"
  // (the next track has no video yet): the current video is stopped, and the
  // same id asked for again later is loaded afresh.
  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player) return;
    if (!videoId) {
      if (loadedIdRef.current) {
        loadedIdRef.current = '';
        if (typeof player.stopVideo === 'function') player.stopVideo();
      }
      return;
    }
    if (videoId === loadedIdRef.current) return;
    if (!canStartVideo(player) || typeof player.loadVideoById !== 'function') return;
    loadedIdRef.current = videoId;
    if (!isPlayingRef.current && typeof player.cueVideoById === 'function') player.cueVideoById(videoId);
    else player.loadVideoById(videoId);
    setCurrentVideoId(videoId);
    if (isPlayingRef.current) requestVideoPlay(player);
  }, [videoId, ready, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playerRef.current) return;
    if (isPlaying && typeof playerRef.current.playVideo === 'function') {
      requestVideoPlay(playerRef.current);
    } else if (!isPlaying && typeof playerRef.current.pauseVideo === 'function') {
      playerRef.current.pauseVideo();
    }
  }, [isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (playerRef.current) reconcileVideoPlay(playerRef.current, isPlaying && !!videoId);
  }, [isPlaying, visible, videoId, playerRef]);

  const pipClass = showVideo ? 'absolute inset-0 z-10' : 'absolute opacity-0 pointer-events-none';
  const pipStyle = showVideo ? {} : { width: '320px', height: '180px', overflow: 'hidden', bottom: '-200px', right: 0 };

  return (
    <div className={pipClass} style={pipStyle}>
      <div ref={containerRef} className="w-full h-full" />
      {!effectiveVideoId && searchQuery && showVideo && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-20">
          <div className="text-center space-y-4">
            <p className="text-muted-foreground">Video not linked yet</p>
            <a
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-opacity"
            >
              Search on YouTube
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
