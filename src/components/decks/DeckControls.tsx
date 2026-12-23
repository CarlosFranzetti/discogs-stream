import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';

const NUDGE_REPEAT_MS = 120;

export const BTN =
  'inline-flex items-center justify-center rounded-md border border-border bg-muted text-foreground min-h-9 min-w-9 px-2 text-xs font-semibold transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 disabled:pointer-events-none';

export function EjectIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 4 3.5 14h17z" />
      <rect x="4" y="16.5" width="16" height="3.5" rx="0.8" />
    </svg>
  );
}

export function HoldButton({
  label,
  disabled,
  onStep,
  track,
  children,
}: {
  label: string;
  disabled: boolean;
  onStep: () => void;
  track: object | null;
  children: ReactNode;
}) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(onStep);
  useEffect(() => {
    stepRef.current = onStep;
  });
  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener('blur', stop);
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', stop);
      stop();
    };
  }, [stop]);
  // A held nudge belongs to one loaded track, even on same-name file swaps.
  useLayoutEffect(() => stop, [disabled, track, stop]);
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    stop();
    stepRef.current();
    timer.current = setInterval(() => stepRef.current(), NUDGE_REPEAT_MS);
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      className={BTN}
      onPointerDown={start}
      onBlur={stop}
      onLostPointerCapture={stop}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          stepRef.current();
        }
      }}
    >
      {children}
    </button>
  );
}

