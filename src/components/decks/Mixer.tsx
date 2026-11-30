import type { CSSProperties } from 'react';
import type { CrossfaderCurve } from '@/lib/mixer';

export interface MixerValues {
  channelA: number;
  channelB: number;
  crossfader: number;
  master: number;
  curve: CrossfaderCurve;
}

export interface MixerProps extends MixerValues {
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
      className="relative h-28 w-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="absolute inset-x-0 bottom-0 bg-primary transition-[height] duration-100" style={{ height: `${pct}%` }} />
    </div>
  );
}

function ChannelStrip({
  name,
  value,
  level,
  onChange,
}: {
  name: 'A' | 'B';
  value: number;
  level?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex h-28 items-stretch gap-1.5">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={value}
          aria-label={`Channel ${name} volume`}
          title="Double-click to reset"
          className={`${RANGE} h-28 w-5`}
          style={VERTICAL}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => onChange(1)}
        />
        <LevelBar level={level ?? value} label={`Channel ${name} level`} />
      </div>
      <span className="text-xs font-semibold text-muted-foreground">{name}</span>
    </div>
  );
}

export function Mixer({ channelA, channelB, crossfader, master, curve, onChange, levelA, levelB }: MixerProps) {
  return (
    <section
      aria-label="Mixer"
      className="flex w-[220px] shrink-0 flex-col gap-4 rounded-lg border border-border bg-card p-3"
    >
      <h2 className="text-center font-sans text-xs font-semibold uppercase tracking-widest text-muted-foreground">Mixer</h2>

      <div className="flex justify-around">
        <ChannelStrip name="A" value={channelA} level={levelA} onChange={(v) => onChange({ channelA: v })} />
        <ChannelStrip name="B" value={channelB} level={levelB} onChange={(v) => onChange({ channelB: v })} />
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
    </section>
  );
}
