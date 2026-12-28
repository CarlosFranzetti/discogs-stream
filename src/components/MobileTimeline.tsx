import { useRef, useState, useEffect, useId, useMemo } from 'react';

interface MobileTimelineProps {
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  trackId?: string;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function buildAmplitudes(seed: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / count;
    const v =
      Math.sin(t * Math.PI * 4 + (seed % 100) * 0.1) * 0.4 +
      Math.sin(t * Math.PI * 9 + (seed % 50) * 0.2) * 0.3 +
      Math.cos(t * Math.PI * 15 + (seed % 30) * 0.15) * 0.2 +
      Math.sin(t * Math.PI * 23 + (seed % 17) * 0.25) * 0.1;
    // Normalize from [-1, 1] to [0.15, 1.0]
    return 0.15 + ((v + 1) / 2) * 0.85;
  });
}

function buildWaveformPath(amplitudes: number[]): string {
  const n = amplitudes.length;
  const w = 100;
  const midY = 20;
  const maxAmp = 17; // 85% of half-height (20 * 0.85)

  const curvePts = (pts: [number, number][]): string => {
    let d = `L ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i - 1];
      const [cx, cy] = pts[i];
      const mpx = ((px + cx) / 2).toFixed(2);
      d += ` C ${mpx} ${py.toFixed(2)},${mpx} ${cy.toFixed(2)},${cx.toFixed(2)} ${cy.toFixed(2)}`;
    }
    return d;
  };

  // Top half: left to right
  const topPts: [number, number][] = amplitudes.map((a, i) => [
    (i / (n - 1)) * w,
    midY - a * maxAmp,
  ]);

  // Bottom half: right to left (reversed), mirrored below midY
  const botPts: [number, number][] = [...amplitudes].reverse().map((a, i) => [
    ((n - 1 - i) / (n - 1)) * w,
    midY + a * maxAmp,
  ]);

  return `M 0 ${midY} ${curvePts(topPts)} L ${w} ${midY} ${curvePts(botPts)} Z`;
}

export function MobileTimeline({ currentTime, duration, onSeek, trackId }: MobileTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  // While dragging, the playhead follows the pointer from local state and the
  // player is told once, on release.
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const uid = useId();
  const isDragging = dragFraction !== null;

  const activePointer = useRef<number | null>(null);
  const cancelDrag = () => {
    activePointer.current = null;
    setDragFraction(null);
  };

  useEffect(() => {
    cancelDrag();
    const onVisibility = () => { if (document.hidden) cancelDrag(); };
    window.addEventListener('blur', cancelDrag);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', cancelDrag);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [trackId]);

  // Either value can be missing for a moment while a video loads; the bar
  // then shows zero rather than passing NaN into the SVG.
  const safeTime = Number.isFinite(currentTime) ? currentTime : 0;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const shownTime = isDragging ? (dragFraction as number) * safeDuration : safeTime;
  const progress = isDragging
    ? (dragFraction as number) * 100
    : safeDuration > 0
      ? Math.max(0, Math.min(100, (safeTime / safeDuration) * 100))
      : 0;

  const amplitudes = useMemo(() => {
    const seed = trackId ? hashString(trackId) : 42;
    return buildAmplitudes(seed, 80);
  }, [trackId]);

  const wavePath = useMemo(() => buildWaveformPath(amplitudes), [amplitudes]);

  const fractionAt = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  // Only pointer events own the gesture. A compatibility mouse click after
  // touch release must never seek a second time.
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || activePointer.current !== null || !safeDuration) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    setDragFraction(fractionAt(event.clientX));
  };

  const abortPointer = (event: React.PointerEvent) => {
    if (activePointer.current === event.pointerId) cancelDrag();
  };

  // Sanitize uid for use in SVG id attributes
  const safeUid = uid.replace(/[^a-zA-Z0-9]/g, '');
  const playedId = `played-${safeUid}`;
  const unplayedId = `unplayed-${safeUid}`;

  return (
    <div className="w-full space-y-1.5">
      {/* Smooth SVG waveform (seekable) */}
      <div
        ref={trackRef}
        className="relative h-[26px] cursor-pointer group touch-none"
        onPointerDown={startDrag}
        onPointerMove={event => {
          if (activePointer.current === event.pointerId) setDragFraction(fractionAt(event.clientX));
        }}
        onPointerUp={event => {
          if (activePointer.current !== event.pointerId) return;
          cancelDrag();
          if (safeDuration) onSeek(fractionAt(event.clientX) * safeDuration);
        }}
        onPointerCancel={abortPointer}
        onLostPointerCapture={abortPointer}
      >
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 100 40"
          preserveAspectRatio="none"
        >
          <defs>
            <clipPath id={playedId}>
              <rect x="0" y="0" width={progress} height="40" />
            </clipPath>
            <clipPath id={unplayedId}>
              <rect x={progress} y="0" width={100 - progress} height="40" />
            </clipPath>
          </defs>
          {/* Unplayed region */}
          <path
            d={wavePath}
            style={{ fill: 'hsl(var(--muted-foreground) / 0.12)' }}
            clipPath={`url(#${unplayedId})`}
          />
          {/* Played region */}
          <path
            d={wavePath}
            style={{ fill: 'hsl(var(--primary) / 0.35)' }}
            clipPath={`url(#${playedId})`}
          />
          {/* Playhead */}
          <line
            x1={progress}
            y1="0"
            x2={progress}
            y2="40"
            style={{ stroke: 'hsl(var(--primary))' }}
            strokeWidth={isDragging ? 1 : 0.5}
          />
        </svg>
      </div>

      <div className="flex justify-between text-[10px] sm:text-xs text-muted-foreground px-1">
        <span>{formatTime(shownTime)}</span>
        <span>{formatTime(safeDuration)}</span>
      </div>
    </div>
  );
}
