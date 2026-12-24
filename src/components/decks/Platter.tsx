import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { angleDeltaToSeconds, extrapolateTime, formatClock, platterAngle } from '@/lib/mixer';

export interface PlatterProps {
  track?: object | null;
  coverUrl?: string;
  time: number;
  isPlaying: boolean;
  disabled?: boolean;
  size?: number;
  onScrubStart?: () => void;
  onScrub?: (deltaSeconds: number) => void;
  onScrubEnd?: (deltaSeconds: number) => void;
  onNudge?: (deltaSeconds: number) => void;
  label: string;
}

type Zone = 'top' | 'rim' | 'none';

const RIM_START = 0.8;
const GROOVES =
  'repeating-radial-gradient(circle at center, transparent 0px, transparent 2px, hsl(var(--vinyl-groove) / 0.55) 3px, transparent 4px)';

function zoneAt(el: HTMLElement, clientX: number, clientY: number): Zone {
  const r = el.getBoundingClientRect();
  const radius = r.width / 2;
  const dist = Math.hypot(clientX - (r.left + radius), clientY - (r.top + r.height / 2));
  if (dist > radius) return 'none';
  return dist <= radius * RIM_START ? 'top' : 'rim';
}

function pointerAngle(el: HTMLElement, clientX: number, clientY: number): number {
  const r = el.getBoundingClientRect();
  return (Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2)) * 180) / Math.PI;
}

export function Platter({
  track,
  coverUrl,
  time,
  isPlaying,
  disabled = false,
  size = 220,
  onScrubStart,
  onScrub,
  onScrubEnd,
  onNudge,
  label,
}: PlatterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef({ time, at: 0 });
  const scrubRef = useRef({ active: false, pointerId: -1, startDisc: 0, lastPointer: 0, accum: 0 });
  const [zone, setZone] = useState<Zone>('none');
  const [dragging, setDragging] = useState(false);

  const callbacks = useRef({ onScrubStart, onScrub, onScrubEnd, onNudge });
  useEffect(() => {
    callbacks.current = { onScrubStart, onScrub, onScrubEnd, onNudge };
  });

  const apply = useCallback((deg: number) => {
    if (discRef.current) discRef.current.style.transform = `rotate(${deg}deg)`;
  }, []);

  const liveTime = useCallback(() => {
    const b = baseRef.current;
    return isPlaying ? extrapolateTime(b.time, performance.now() - b.at) : b.time;
  }, [isPlaying]);

  // Re-base whenever the reported time changes or playback starts/stops, so
  // the disc never coasts from a stale timestamp.
  useEffect(() => {
    baseRef.current = { time, at: performance.now() };
    if (!scrubRef.current.active) apply(platterAngle(time));
  }, [time, isPlaying, apply]);

  // Smooth rotation between time updates.
  useEffect(() => {
    if (!isPlaying) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const tick = () => {
      if (!scrubRef.current.active) {
        const b = baseRef.current;
        apply(platterAngle(extrapolateTime(b.time, performance.now() - b.at)));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, apply]);

  // Native non-passive wheel listener for rim nudging.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      if (zoneAt(el, e.clientX, e.clientY) !== 'rim') return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const seconds = Math.max(-0.25, Math.min(0.25, px * 0.002));
      if (seconds !== 0) callbacks.current.onNudge?.(seconds);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [disabled]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = rootRef.current;
    if (disabled || !el || e.button !== 0 || scrubRef.current.active) return;
    if (zoneAt(el, e.clientX, e.clientY) !== 'top') return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // The browser may already have cancelled this pointer.
      return;
    }
    scrubRef.current = {
      active: true,
      pointerId: e.pointerId,
      startDisc: platterAngle(liveTime()),
      lastPointer: pointerAngle(el, e.clientX, e.clientY),
      accum: 0,
    };
    setDragging(true);
    callbacks.current.onScrubStart?.();
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = rootRef.current;
    if (!el || disabled) return;
    const s = scrubRef.current;
    if (s.active && e.pointerId !== s.pointerId) return;
    if (!s.active) {
      const z = zoneAt(el, e.clientX, e.clientY);
      if (z !== zone) setZone(z);
      return;
    }
    const a = pointerAngle(el, e.clientX, e.clientY);
    let d = a - s.lastPointer;
    if (d > 180) d -= 360;
    else if (d < -180) d += 360;
    s.lastPointer = a;
    s.accum += d;
    apply(s.startDisc + s.accum);
    callbacks.current.onScrub?.(angleDeltaToSeconds(s.accum));
  };

  /** Ends the scrub; `commit` false abandons it without seeking. */
  const finishScrub = (pointerId: number, commit: boolean) => {
    const s = scrubRef.current;
    if (!s.active || pointerId !== s.pointerId) return;
    s.active = false;
    setDragging(false);
    const el = rootRef.current;
    if (el?.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
    // Snap back to the playhead; the consumer seeks, then `time` re-syncs us.
    apply(platterAngle(liveTime()));
    if (commit) callbacks.current.onScrubEnd?.(angleDeltaToSeconds(s.accum));
  };
  const endScrub = (e: PointerEvent<HTMLDivElement>) => finishScrub(e.pointerId, true);
  const abortScrub = (e: PointerEvent<HTMLDivElement>) => finishScrub(e.pointerId, false);

  const cancelDrag = useCallback(() => {
    const s = scrubRef.current;
    if (!s.active) return;
    s.active = false;
    const el = rootRef.current;
    if (el?.hasPointerCapture(s.pointerId)) el.releasePointerCapture(s.pointerId);
    setDragging(false);
    setZone('none');
    apply(platterAngle(baseRef.current.time));
  }, [apply]);

  // Ready-to-ready swaps can replace even a file with the same name.
  useLayoutEffect(() => {
    cancelDrag();
  }, [track, disabled, cancelDrag]);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) cancelDrag(); };
    window.addEventListener('blur', cancelDrag);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', cancelDrag);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cancelDrag]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      callbacks.current.onNudge?.(e.key === 'ArrowLeft' ? -0.1 : 0.1);
    }
  };

  const cursor = disabled
    ? 'default'
    : dragging
      ? 'grabbing'
      : zone === 'top'
        ? 'grab'
        : zone === 'rim'
          ? 'ew-resize'
          : 'default';
  const labelSize = size * 0.38;
  const spindle = size * 0.04;

  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={`Deck ${label} platter`}
      aria-valuemin={0}
      aria-valuenow={Math.round(time * 10) / 10}
      aria-valuetext={formatClock(time)}
      aria-disabled={disabled}
      className={`relative shrink-0 select-none rounded-full touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${disabled ? 'opacity-50' : ''}`}
      style={{ width: size, height: size, cursor }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endScrub}
      onPointerCancel={abortScrub}
      onLostPointerCapture={abortScrub}
      onPointerLeave={() => {
        if (!scrubRef.current.active) setZone('none');
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={discRef}
        className="absolute inset-0 rounded-full bg-vinyl-black shadow-vinyl"
        style={{ backgroundImage: GROOVES, willChange: 'transform' }}
      >
        <div
          className="absolute rounded-full overflow-hidden bg-muted"
          style={{
            width: labelSize,
            height: labelSize,
            left: (size - labelSize) / 2,
            top: (size - labelSize) / 2,
          }}
        >
          {coverUrl && (
            <img src={coverUrl} alt="" draggable={false} className="h-full w-full object-cover pointer-events-none" />
          )}
        </div>
        <div
          className="absolute rounded-full bg-background border border-border"
          style={{ width: spindle, height: spindle, left: (size - spindle) / 2, top: (size - spindle) / 2 }}
        />
        {/* Position marker: from the label edge to the rim */}
        <div
          className="absolute bg-primary rounded-full"
          style={{
            width: 3,
            height: size / 2 - labelSize / 2 - size * 0.03,
            left: size / 2 - 1.5,
            top: size * 0.02,
          }}
        />
      </div>
    </div>
  );
}
