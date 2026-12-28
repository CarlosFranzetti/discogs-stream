import { memo, useRef, useCallback, useLayoutEffect, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Rewind, FastForward, ThumbsUp, ThumbsDown, Shuffle, Volume2 } from 'lucide-react';
import { Slider } from '@/components/ui/slider';

interface MobileTransportControlsProps {
  trackId?: string;
  direct?: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  isDisliked: boolean;
  isShuffle?: boolean;
  volume?: number;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSkipBackward: (seconds?: number) => void;
  onSkipForward: (seconds?: number) => void;
  onLike: () => void;
  onDislike: () => void;
  onToggleShuffle?: () => void;
  onVolumeChange?: (value: number[]) => void;
}

export const MobileTransportControls = memo(function MobileTransportControls({
  trackId,
  direct,
  isPlaying,
  isLiked,
  isDisliked,
  isShuffle,
  volume = 100,
  onTogglePlay,
  onPrevious,
  onNext,
  onSkipBackward,
  onSkipForward,
  onLike,
  onDislike,
  onToggleShuffle,
  onVolumeChange,
}: MobileTransportControlsProps) {
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isHoldingRewind, setIsHoldingRewind] = useState(false);
  const [isHoldingForward, setIsHoldingForward] = useState(false);

  // The scan interval outlives renders, so it calls the newest props through
  // a ref. Each tick is a relative step; it never carries a captured position.
  const skipRef = useRef({ onSkipBackward, onSkipForward });
  skipRef.current = { onSkipBackward, onSkipForward };

  const stopHold = useCallback(() => {
    if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
    if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    holdTimeoutRef.current = null;
    holdIntervalRef.current = null;
    setIsHoldingRewind(false);
    setIsHoldingForward(false);
  }, []);

  useLayoutEffect(() => {
    const onVisibility = () => { if (document.hidden) stopHold(); };
    window.addEventListener('blur', stopHold);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', stopHold);
      document.removeEventListener('visibilitychange', onVisibility);
      stopHold();
    };
  }, [stopHold, trackId, direct]);

  const startHold = useCallback((direction: 'back' | 'forward') => {
    stopHold();
    const step = (seconds: number) => {
      if (direction === 'back') skipRef.current.onSkipBackward(seconds);
      else skipRef.current.onSkipForward(seconds);
    };
    step(5);
    holdTimeoutRef.current = setTimeout(() => {
      holdTimeoutRef.current = null;
      if (direction === 'back') setIsHoldingRewind(true);
      else setIsHoldingForward(true);
      holdIntervalRef.current = setInterval(() => step(1), 100);
    }, 300);
  }, [stopHold]);

  const handleRewindStart = useCallback(() => startHold('back'), [startHold]);
  const handleForwardStart = useCallback(() => startHold('forward'), [startHold]);

  return (
    <div className="flex flex-col gap-2 shrink-0">
      {/* Main controls row */}
      <div className="flex flex-wrap items-center justify-between">
        {/* Shuffle */}
        <button
          onClick={onToggleShuffle}
          className={`control-button w-10 h-10 rounded-full flex items-center justify-center transition-all ${
            isShuffle ? 'text-primary bg-primary/20' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label="Toggle Shuffle"
          aria-pressed={!!isShuffle}
        >
          <Shuffle className="w-3 h-3" />
        </button>

        {/* Rewind */}
        <button
          onPointerDown={handleRewindStart}
          onClick={event => { if (event.detail === 0) onSkipBackward(5); }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onLostPointerCapture={stopHold}
          className={`control-button touch-none w-10 h-10 rounded-full flex items-center justify-center transition-all ${
            isHoldingRewind ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label="Rewind"
        >
          <Rewind className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
        </button>

        {/* Previous */}
        <button
          onClick={onPrevious}
          className="control-button w-10 h-10 rounded-full flex items-center justify-center text-foreground hover:bg-muted transition-all"
          aria-label="Previous track"
        >
          <SkipBack className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>

        {/* Play/Pause */}
        <button
          onClick={onTogglePlay}
          className="control-button control-button-primary w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center bg-primary text-primary-foreground shadow-glow transition-all active:scale-95"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause className="w-5 h-5 sm:w-6 sm:h-6" />
          ) : (
            <Play className="w-5 h-5 sm:w-6 sm:h-6 ml-0.5" />
          )}
        </button>

        {/* Next */}
        <button
          onClick={onNext}
          className="control-button w-10 h-10 rounded-full flex items-center justify-center text-foreground hover:bg-muted transition-all"
          aria-label="Next track"
        >
          <SkipForward className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>

        {/* Fast forward */}
        <button
          onPointerDown={handleForwardStart}
          onClick={event => { if (event.detail === 0) onSkipForward(5); }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onLostPointerCapture={stopHold}
          className={`control-button touch-none w-10 h-10 rounded-full flex items-center justify-center transition-all ${
            isHoldingForward ? 'bg-primary/20 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label="Fast forward"
        >
          <FastForward className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
        </button>

        {/* Like */}
        <button
          onClick={onLike}
          className={`control-button w-10 h-10 rounded-full flex items-center justify-center transition-all ${
            isLiked ? 'text-success bg-success/20' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label="Like track"
          aria-pressed={isLiked}
        >
          <ThumbsUp className="w-3 h-3" />
        </button>
      </div>

      {/* Volume row: Dislike | Volume slider */}
      <div className="flex items-center justify-center gap-2 px-3">
        {/* Dislike */}
        <button
          onClick={onDislike}
          className={`control-button w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${
            isDisliked ? 'text-destructive bg-destructive/20' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
          aria-label="Dislike track"
          aria-pressed={isDisliked}
        >
          <ThumbsDown className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
        </button>

        {/* Volume slider */}
        <div className="flex items-center gap-2 flex-1 max-w-xs ml-2">
          <Volume2 className="w-3 h-3 text-muted-foreground shrink-0" />
          <Slider
            value={[volume]}
            onValueChange={onVolumeChange}
            max={100}
            step={1}
            thumbLabel="Volume"
            className="w-full h-10"
          />
          <span className="text-[10px] text-muted-foreground shrink-0 w-7 text-right">{volume}%</span>
        </div>
      </div>
    </div>
  );
});
