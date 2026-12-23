import { bands, flat, type Equalizer } from './channelGraph';
import type { CSSProperties } from 'react';
import type { CrossfaderCurve } from '@/lib/mixer';

export interface MixerValues {
  eqA: Equalizer;
  eqB: Equalizer;
  listen: 'A' | 'B' | null;
  split: boolean;
  phones: number;
  channelA: number;
  channelB: number;
  crossfader: number;
  master: number;
  curve: CrossfaderCurve;
}

export interface MixerProps extends MixerValues {
  localA: boolean;
  localB: boolean;
  splitReady: boolean;
  onChange: (patch: Partial<MixerValues>) => void;
  /** Effective 0..1 gains, shown as small level bars. */
  levelA?: number;
  levelB?: number;
}

const VERTICAL: CSSProperties = { writingMode: 'vertical-lr', direction: 'rtl' };
const RANGE = 'cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded';

function LevelBar({ level, label }: { level: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, level)) * 100);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="relative h-20 w-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="absolute inset-x-0 bottom-0 bg-primary transition-[height] duration-100" style={{ height: `${pct}%` }} />
    </div>
  );
}

function ChannelStrip({
  name, eq, onEq, available,
  value,
  level,
  onChange,
}: {
  name: 'A' | 'B';
  eq: Equalizer;
  onEq: (eq: Equalizer) => void;
  available: boolean;
  value: number;
  level?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <div className="flex w-full items-center justify-between">
        <strong className="text-sm text-primary">{name}</strong>
        <button type="button" disabled={!available} onClick={() => onEq(flat)}
          className="rounded border border-border px-2 py-0.5 text-[10px] hover:bg-muted disabled:opacity-40"
          aria-label={`Reset channel ${name} EQ`}>Flat</button>
      </div>
      {bands.map(band => {
        const db = eq[band];
        return (
          <label key={band} className={`block w-full text-[11px] ${available ? '' : 'opacity-50'}`}>
            <span className="flex justify-between">
              <span>{band}</span>
              <span className={`font-mono ${db && available ? 'text-primary' : 'text-muted-foreground'}`}>
                {available ? `${db > 0 ? '+' : ''}${db} dB` : 'N/A'}
              </span>
            </span>
            <input type="range" min={-12} max={12} step={1} disabled={!available}
              value={db} className={`${RANGE} block h-4 w-full min-w-0 disabled:cursor-default`}
              aria-label={`Channel ${name} ${band}`} aria-valuetext={`${db} dB`}
              title="Double-click for 0 dB"
              onDoubleClick={() => onEq({ ...eq, [band]: 0 })}
              onChange={e => onEq({ ...eq, [band]: Number(e.target.value) })} />
          </label>
        );
      })}
      <div className="flex h-20 items-stretch gap-1.5">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={value}
          aria-label={`Channel ${name} volume`}
          title="Double-click to reset"
          className={`${RANGE} h-20 w-5`}
          style={VERTICAL}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => onChange(1)}
        />
        <LevelBar level={level ?? value} label={`Channel ${name} level`} />
      </div>
      <span className="text-xs font-semibold text-muted-foreground">Vol {Math.round(value * 100)}%</span>
    </div>
  );
}

export function Mixer({ channelA, channelB, crossfader, master, curve, onChange, levelA, levelB, eqA, eqB, localA, localB, splitReady, split, listen, phones }: MixerProps) {
  return (
    <section
      aria-label="Mixer"
      className="flex w-[248px] shrink-0 flex-col gap-2 rounded-lg border border-border bg-card p-3"
    >
      <h2 className="text-center font-sans text-xs font-semibold uppercase tracking-widest text-muted-foreground">Mixer</h2>

      <div className="grid grid-cols-2 gap-5">
        <ChannelStrip name="A" eq={eqA} available={localA} onEq={eqA => onChange({ eqA })} value={channelA} level={levelA} onChange={(v) => onChange({ channelA: v })} />
        <ChannelStrip name="B" eq={eqB} available={localB} onEq={eqB => onChange({ eqB })} value={channelB} level={levelB} onChange={(v) => onChange({ channelB: v })} />
      </div>

      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span className="flex justify-between">
          <span>Master</span>
          <span className="tabular-nums">{Math.round(master * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={master}
          aria-label="Master volume"
          title="Double-click to reset"
          className={`${RANGE} h-5 w-full`}
          onChange={(e) => onChange({ master: Number(e.target.value) })}
          onDoubleClick={() => onChange({ master: 1 })}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span className="flex justify-between font-semibold">
          <span>A</span>
          <span aria-hidden>←→</span>
          <span>B</span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={crossfader}
          aria-label="Crossfader, A to B"
          title="Double-click to centre"
          className={`${RANGE} h-6 w-full`}
          onChange={(e) => onChange({ crossfader: Number(e.target.value) })}
          onDoubleClick={() => onChange({ crossfader: 0.5 })}
        />
      </label>

      <div role="group" aria-label="Crossfader curve" className="grid grid-cols-2 gap-1">
        {(['smooth', 'cut'] as const).map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={curve === c}
            onClick={() => onChange({ curve: c })}
            className={`min-h-9 rounded-md border text-xs font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              curve === c
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-muted text-foreground hover:bg-muted/70'
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="space-y-1 border-t border-border pt-2 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-pressed={split} disabled={!split && !splitReady}
            className="rounded border border-border px-2 py-1 font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50"
            onClick={() => onChange({ split: !split, listen: null })}>Split Cue</button>
          {(['A', 'B'] as const).map(id => (
            <button type="button" key={id} aria-label={`Monitor deck ${id}`}
              disabled={!split || !(id === 'A' ? localA : localB)}
              aria-pressed={listen === id}
              onClick={() => onChange({ listen: listen === id ? null : id })}
              className="rounded border border-border px-2 py-1 font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-40">
              Cue {id}
            </button>
          ))}
        </div>
        {split && <label className="flex items-center gap-2">
          Phones
          <input type="range" min={0} max={1} step={0.01} value={phones} aria-label="Headphone volume"
            className={`${RANGE} h-5 min-w-0 flex-1`} onChange={e => onChange({ phones: Number(e.target.value) })} />
          {Math.round(phones * 100)}%
        </label>}
        <p className="leading-tight text-muted-foreground" role="status">
          {split ? 'L master · R cue (mono). Lower the incoming fader before playing.'
            : splitReady ? 'Stereo · Split sends L master / R cue.'
            : 'EQ and Split Cue require local audio. Eject streams to split.'}
        </p>
      </div>
    </section>
  );
}
