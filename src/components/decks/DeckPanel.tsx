import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { Minus, Pause, Play, Plus, X } from 'lucide-react';
import { BTN, EjectIcon, HoldButton } from './DeckControls';
import { Platter } from './Platter';
import type { FileDeck, HybridApi } from './useHybridDeck';
import type { DeckId, DeckState } from './useDeck';
import { formatClock } from '@/lib/mixer';
import { getTrackDragData, hasTrackDragData } from '@/lib/dnd';

export interface DeckPanelProps {
  id: DeckId;
  state: DeckState | FileDeck;
  api: HybridApi;
  onDropTrackId?: (trackId: string) => void;
  mirrored?: boolean;
  /** Inline, non-blocking message for this deck (for example why a load was refused). */
  notice?: string | null;
  /** False while the decks are hidden: the platter stops animating. */
  active?: boolean;
  split?: boolean;
}

const PITCH_REASON = 'Load a local audio file to use continuous pitch. YouTube only offers fixed speeds.';

function statusLine(state: DeckState): { text: string; error: boolean } | null {
  if (state.bufferingPlay) return { text: 'Starting… Cancel to stop.', error: false };
  if ((state.status === 'loading' || state.status === 'playing' || state.status === 'paused' || state.status === 'ready' || state.status === 'ended') && state.error) return { text: state.error, error: true };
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

export function DeckPanel({ id, state, api, onDropTrackId, mirrored = false, notice = null, active = true, split = false }: DeckPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const local = 'pitch' in state;
  const speedOnly = 'pitchFollowsSpeed' in state && !state.pitchFollowsSpeed;
  const control = speedOnly ? 'speed' : 'pitch';
  const speed = state.speed;
  const rateHint = speed?.available.length
    ? ' YouTube reports ' + speed.available.map(n => n + '×').join(', ') + ' for this video.'
    : '';
  const pitch = 'pitch' in state ? state.pitch : 0;
  const nudgeStep = local ? 0.02 : 0.2;
  const [dragOver, setDragOver] = useState(false);
  const scrubStartRef = useRef(0);
  const { status, track, time, duration, cue, retryable } = state;

  const empty = status === 'empty' || status === 'resolving';
  const blocked = split && 'processed' in state && !state.processed && status !== 'error' && status !== 'loading';
  const inactive = blocked || empty || status === 'error' || (local && status === 'loading');
  const playing = status === 'playing';
  const line = 'switching' in state && state.switching
    ? { text: 'Checking stream… Play or CUE to keep file', error: false }
    : statusLine(state);
  const cover =
    track?.coverUrl && !track.coverUrl.includes('placeholder') ? track.coverUrl : undefined;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0;
  const cuePct = duration > 0 ? Math.min(100, Math.max(0, (cue / duration) * 100)) : 0;

  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (!hasTrackDragData(e) && !e.dataTransfer.types.includes('Files')) return;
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
    const file = e.dataTransfer.files?.[0];
    if (file) {
      e.preventDefault();
      if (api.canLoad()) api.loadFile(file);
      return;
    }
    const trackId = getTrackDragData(e);
    if (!trackId) return;
    e.preventDefault();
    onDropTrackId?.(trackId);
  };

  const movementDisabled = !active || inactive || !!state.bufferingPlay;
  const seekDisabled = movementDisabled || !Number.isFinite(duration) || duration <= 0;
  const position = seekDisabled ? 0 : Math.min(duration, Math.max(0, time));
  const onSeekKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (seekDisabled || e.altKey || e.ctrlKey || e.metaKey) return;
    let target: number;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowRight': target = position + 1; break;
      case 'ArrowDown':
      case 'ArrowLeft': target = position - 1; break;
      case 'PageUp': target = position + 10; break;
      case 'PageDown': target = position - 10; break;
      case 'Home': target = 0; break;
      case 'End': target = duration; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    api.seek(Math.min(duration, Math.max(0, target)));
  };

  const seekFromBar = (e: MouseEvent<HTMLDivElement>) => {
    if (seekDisabled) return;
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
  const ejectLocked = playing || !!state.bufferingPlay;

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
      {blocked && <p role="status" className="text-xs text-destructive">Mixer unavailable. Turn off Split Cue to play this file.</p>}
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
            <p role={line.error ? 'status' : undefined} className={`flex items-center gap-2 text-xs ${line.error ? 'text-destructive' : 'text-muted-foreground'}`}>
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
        <input ref={fileInput} type="file" accept="audio/*,.flac,.aiff,.wav,.m4a" hidden
          aria-label={`Choose audio for deck ${id}`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) api.loadFile(file);
            e.target.value = '';
          }}
        />
        <button type="button" className={BTN} disabled={ejectLocked}
          title="Load audio from this device. Files stay in this tab."
          aria-label={`Open local audio on deck ${id}`}
          onClick={() => fileInput.current?.click()}>File</button>
      </header>

      <div className={`flex items-center justify-center gap-3 ${mirrored ? 'flex-row-reverse' : ''}`}>
        <Platter
          label={id}
          coverUrl={cover}
          time={time}
          isPlaying={playing && active}
          disabled={movementDisabled}
          track={track}
          onScrubStart={() => {
            scrubStartRef.current = time;
          }}
          onScrubEnd={(delta) => api.seek(scrubStartRef.current + delta)}
          onNudge={api.nudge}
        />
        <div className="flex w-14 shrink-0 flex-col items-center gap-1"
          title={speedOnly ? 'Speed in percent. This browser may preserve pitch. Double-click to reset.' : local ? 'Pitch in percent. Double-click to reset.' : PITCH_REASON + rateHint}>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{speedOnly || (!local && state.track) ? 'Speed' : 'Pitch'}</span>
          <input type="range" min={-8} max={8} step={0.1} value={pitch}
            disabled={!local || inactive}
            aria-label={`Deck ${id} ${control}`} aria-valuetext={local ? `${pitch.toFixed(1)} percent` : 'Unavailable'}
            className="h-28 w-6 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
            style={{ writingMode: 'vertical-lr', direction: 'ltr' }}
            onChange={e => api.setPitch(e.currentTarget.valueAsNumber)}
            onDoubleClick={() => api.setPitch(0)}
          />
          <output className="font-mono text-xs tabular-nums text-primary">
            {local ? `${pitch > 0 ? '+' : ''}${pitch.toFixed(1)}%` : speed?.current !== undefined ? speed.current + '×' : 'N/A'}
            {!local && <span className="sr-only">{PITCH_REASON + rateHint}</span>}
          </output>
          {local ? (
            <button type="button" className="rounded border border-border px-2 py-1 text-xs hover:bg-muted"
              aria-label={`Reset deck ${id} ${control}`} onClick={() => api.setPitch(0)}>Zero</button>
          ) : <span className="text-center text-[10px] text-muted-foreground">Files only</span>}
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
        <span className="w-10 text-right">{formatClock(time)}</span>
        <div
          role="slider"
          tabIndex={seekDisabled ? -1 : 0}
          aria-label={`Deck ${id} position`}
          aria-disabled={seekDisabled}
          aria-valuemin={0}
          aria-valuemax={seekDisabled ? 0 : duration}
          aria-valuenow={position}
          aria-valuetext={seekDisabled ? 'Unavailable' : `${formatClock(position)} of ${formatClock(duration)}`}
          title="Arrows move 1 second, Page Up/Down 10 seconds, Home/End jump to start/end"
          className={`relative h-3 flex-1 rounded-full bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${seekDisabled ? '' : 'cursor-pointer'}`}
          onKeyDown={onSeekKey}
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
          disabled={inactive || state.bufferingPlay}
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
          aria-label={state.bufferingPlay ? `Cancel playback start on deck ${id}` : playing ? `Pause deck ${id}` : `Play deck ${id}`}
          disabled={inactive}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:pointer-events-none"
          onClick={api.toggle}
        >
          {state.bufferingPlay ? <X className="h-5 w-5" /> : playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
        <HoldButton track={state.track} label={`Nudge deck ${id} back`} disabled={movementDisabled} onStep={() => api.nudge(-nudgeStep)}>
          <Minus className="h-4 w-4" />
        </HoldButton>
        <HoldButton track={state.track} label={`Nudge deck ${id} forward`} disabled={movementDisabled} onStep={() => api.nudge(nudgeStep)}>
          <Plus className="h-4 w-4" />
        </HoldButton>
        <button
          type="button"
          aria-label={`Eject deck ${id}`}
          title={state.bufferingPlay ? 'Cancel playback startup to eject' : ejectLocked ? 'Pause the deck to eject' : 'Eject'}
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
