import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { Lock, Minus, Pause, Play, Plus } from 'lucide-react';
import { BTN, EjectIcon, HoldButton } from './DeckControls';
import { Platter } from './Platter';
import type { DeckApi, DeckId, DeckState } from './useDeck';
import { formatClock } from '@/lib/mixer';
import { getTrackDragData, hasTrackDragData } from '@/lib/dnd';

export interface DeckPanelProps {
  id: DeckId;
  state: DeckState;
  api: DeckApi;
  onDropTrackId?: (trackId: string) => void;
  mirrored?: boolean;
  /** Inline, non-blocking message for this deck (for example why a load was refused). */
  notice?: string | null;
  /** False while the decks are hidden: the platter stops animating. */
  active?: boolean;
}

const PITCH_REASON =
  "YouTube's player only allows fixed speeds. Pitch and true scratch need a direct audio stream, which is not available yet.";
const NUDGE_STEP = 0.2;

function statusLine(state: DeckState): { text: string; error: boolean } | null {
  switch (state.status) {
    case 'resolving':
      return { text: 'Finding stream…', error: false };
    case 'loading':
      return { text: 'Loading…', error: false };
    case 'error':
      return { text: state.error ?? 'Playback error', error: true };
    default:
      return null;
  }
}

export function DeckPanel({ id, state, api, onDropTrackId, mirrored = false, notice = null, active = true }: DeckPanelProps) {
  const [dragOver, setDragOver] = useState(false);
  const scrubStartRef = useRef(0);
  const { status, track, time, duration, cue, retryable } = state;

  const empty = status === 'empty' || status === 'resolving';
  const inactive = empty || status === 'error';
  const playing = status === 'playing';
  const line = statusLine(state);
  const cover =
    track?.coverUrl && !track.coverUrl.includes('placeholder') ? track.coverUrl : undefined;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0;
  const cuePct = duration > 0 ? Math.min(100, Math.max(0, (cue / duration) * 100)) : 0;

  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (!hasTrackDragData(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };
  const onDragLeave = (e: DragEvent<HTMLElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setDragOver(false);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    setDragOver(false);
    const trackId = getTrackDragData(e);
    if (!trackId) return;
    e.preventDefault();
    onDropTrackId?.(trackId);
  };

  const seekFromBar = (e: MouseEvent<HTMLDivElement>) => {
    if (inactive || duration <= 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    api.seek(((e.clientX - r.left) / r.width) * duration);
  };

  const onCueDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is best effort; leave/cancel still release the hold.
    }
    api.cuePress();
  };
  const onCueKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) api.cuePress();
  };
  const onCueKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') api.cueRelease();
  };
  const ejectLocked = playing;

  return (
    <section
      aria-label={`Deck ${id}`}
      className={`relative flex min-w-0 flex-1 flex-col gap-3 rounded-lg border bg-card p-3 transition-colors ${
        dragOver ? 'border-primary' : 'border-border'
      }`}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {notice && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-2 top-2 z-10 rounded-md border border-border bg-card/95 px-2 py-1.5 text-xs text-foreground shadow"
        >
          {notice}
        </p>
      )}

      <div
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 -z-10 opacity-0"
        style={{ width: 320, height: 180, overflow: 'hidden' }}
      >
        <div ref={api.mountRef} className="h-full w-full" />
      </div>

      {/* Fixed minimum height: a status line on one deck must not push its
          platter out of line with the other deck's. */}
      <header className={`flex min-h-[58px] items-start gap-3 ${mirrored ? 'flex-row-reverse text-right' : ''}`}>
        <span className="text-4xl font-bold leading-none text-primary">{id}</span>
        <div className="min-w-0 flex-1">
          {track ? (
            <>
              <p className="truncate text-sm font-semibold text-foreground">{track.title}</p>
              <p className="truncate text-xs text-muted-foreground">{track.artist}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Drop a track here or press {id} in the library
            </p>
          )}
          {line && (
            <p className={`flex items-center gap-2 text-xs ${line.error ? 'text-destructive' : 'text-muted-foreground'}`}>
              <span className="truncate">{line.text}</span>
              {line.error && retryable && (
                <button
                  type="button"
                  onClick={api.retry}
                  className="shrink-0 rounded border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Retry
                </button>
              )}
            </p>
          )}
        </div>
      </header>

      <div className={`flex items-center justify-center gap-3 ${mirrored ? 'flex-row-reverse' : ''}`}>
        <Platter
          label={id}
          coverUrl={cover}
          time={time}
          isPlaying={playing && active}
          disabled={inactive}
          onScrubStart={() => {
            scrubStartRef.current = time;
          }}
          onScrubEnd={(delta) => api.seek(scrubStartRef.current + delta)}
          onNudge={api.nudge}
        />
        <div
          className="flex w-12 shrink-0 flex-col items-center gap-1 opacity-60"
          title={PITCH_REASON}
          aria-label="Pitch fader, locked"
        >
          <input
            type="range"
            min={-8}
            max={8}
            step={0.1}
            value={0}
            disabled
            readOnly
            aria-label={`Deck ${id} pitch, locked`}
            className="h-28 w-4 cursor-not-allowed accent-primary"
            style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
          />
          <span className="text-[10px] tabular-nums text-muted-foreground">0%</span>
          <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <span className="text-center text-[10px] leading-tight text-muted-foreground">Pitch locked</span>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
        <span className="w-10 text-right">{formatClock(time)}</span>
        <div
          role="presentation"
          className={`relative h-3 flex-1 rounded-full bg-muted ${inactive ? '' : 'cursor-pointer'}`}
          onClick={seekFromBar}
        >
          <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          {cue > 0 && (
            <div
              className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-foreground"
              style={{ left: `${cuePct}%` }}
              title="Cue point"
            />
          )}
        </div>
        <span className="w-10">{duration > 0 ? formatClock(time - duration) : '--:--'}</span>
      </div>

      <div className={`flex items-center justify-center gap-2 ${mirrored ? 'flex-row-reverse' : ''}`}>
        <button
          type="button"
          aria-label={`Deck ${id} cue`}
          title={
            playing
              ? 'Return to the cue point and pause'
              : 'Set the cue point here. Hold at the cue point to preview.'
          }
          disabled={inactive}
          className={`${BTN} w-14 touch-none`}
          onPointerDown={onCueDown}
          onPointerUp={api.cueRelease}
          onPointerCancel={api.cueRelease}
          onPointerLeave={api.cueRelease}
          onLostPointerCapture={api.cueRelease}
          onBlur={api.cueRelease}
          onKeyDown={onCueKeyDown}
          onKeyUp={onCueKeyUp}
        >
          CUE
        </button>
        <button
          type="button"
          aria-label={playing ? `Pause deck ${id}` : `Play deck ${id}`}
          disabled={inactive}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none"
          onClick={api.toggle}
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
        <HoldButton label={`Nudge deck ${id} back`} disabled={inactive} onStep={() => api.nudge(-NUDGE_STEP)}>
          <Minus className="h-4 w-4" />
        </HoldButton>
        <HoldButton label={`Nudge deck ${id} forward`} disabled={inactive} onStep={() => api.nudge(NUDGE_STEP)}>
          <Plus className="h-4 w-4" />
        </HoldButton>
        <button
          type="button"
          aria-label={`Eject deck ${id}`}
          title={ejectLocked ? 'Pause the deck to eject' : 'Eject'}
          disabled={empty}
          aria-disabled={ejectLocked || undefined}
          className={`${BTN} ${ejectLocked ? 'cursor-not-allowed opacity-40' : ''}`}
          onClick={() => {
            if (!ejectLocked) api.eject();
          }}
        >
          <EjectIcon className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
