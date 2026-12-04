/** Pure mixer / turntable maths for the Decks view. */

export type CrossfaderCurve = 'smooth' | 'cut';

/** Degrees a 33 1/3 rpm record turns per second of audio. */
const DEGREES_PER_SECOND = 200;

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** x: 0 = full deck A, 1 = full deck B. */
export function crossfadeGains(x: number, curve: CrossfaderCurve): { a: number; b: number } {
  const p = clamp01(x);
  if (curve === 'cut') {
    const a = p <= 0.9 ? 1 : (1 - p) / 0.1;
    const b = p >= 0.1 ? 1 : p / 0.1;
    return { a: clamp01(a), b: clamp01(b) };
  }
  return {
    a: Math.cos((Math.PI / 2) * p),
    b: Math.cos((Math.PI / 2) * (1 - p)),
  };
}

/** All inputs 0..1; returns an integer 0..100 for player.setVolume. */
export function deckVolume(channel: number, crossGain: number, master: number): number {
  return Math.round(clamp01(channel) * clamp01(crossGain) * clamp01(master) * 100);
}

/** Platter angle in degrees, [0, 360). */
export function platterAngle(seconds: number, rate = 1): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(rate)) return 0;
  const deg = (seconds * rate * DEGREES_PER_SECOND) % 360;
  return deg < 0 ? deg + 360 : deg;
}

export function angleDeltaToSeconds(deltaDegrees: number): number {
  return deltaDegrees / DEGREES_PER_SECOND;
}

/** m:ss, negatives as -m:ss, non-finite as 0:00. */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  const negative = seconds < 0;
  const total = Math.floor(Math.abs(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const text = `${m}:${s.toString().padStart(2, '0')}`;
  return negative && total > 0 ? `-${text}` : text;
}

/** Longest the platter coasts past the last reported playhead (stalled audio must not keep it turning). */
export const MAX_EXTRAPOLATE_SECONDS = 0.5;

/** Playhead estimate between polls: base time plus elapsed time, capped. */
export function extrapolateTime(baseSeconds: number, elapsedMs: number, capSeconds = MAX_EXTRAPOLATE_SECONDS): number {
  if (!Number.isFinite(baseSeconds)) return 0;
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) / 1000 : 0;
  return baseSeconds + Math.min(elapsed, capSeconds);
}
