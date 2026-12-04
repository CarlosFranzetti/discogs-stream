import { describe, it, expect } from 'vitest';
import {
  crossfadeGains,
  deckVolume,
  platterAngle,
  angleDeltaToSeconds,
  formatClock,
  extrapolateTime,
} from './mixer';

describe('crossfadeGains smooth', () => {
  it('has full A at 0 and full B at 1', () => {
    const l = crossfadeGains(0, 'smooth');
    const r = crossfadeGains(1, 'smooth');
    expect(l.a).toBeCloseTo(1);
    expect(l.b).toBeCloseTo(0);
    expect(r.a).toBeCloseTo(0);
    expect(r.b).toBeCloseTo(1);
  });
  it('is about 0.707 each at the midpoint', () => {
    const m = crossfadeGains(0.5, 'smooth');
    expect(m.a).toBeCloseTo(Math.SQRT1_2);
    expect(m.b).toBeCloseTo(Math.SQRT1_2);
  });
  it('clamps out-of-range input', () => {
    expect(crossfadeGains(-3, 'smooth')).toEqual(crossfadeGains(0, 'smooth'));
    expect(crossfadeGains(7, 'smooth')).toEqual(crossfadeGains(1, 'smooth'));
  });
});

describe('crossfadeGains cut', () => {
  it('has endpoints', () => {
    expect(crossfadeGains(0, 'cut')).toEqual({ a: 1, b: 0 });
    expect(crossfadeGains(1, 'cut')).toEqual({ a: 0, b: 1 });
  });
  it('is full on both decks across the middle', () => {
    for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const g = crossfadeGains(x, 'cut');
      expect(g.a).toBeCloseTo(1);
      expect(g.b).toBeCloseTo(1);
    }
  });
  it('cuts linearly over the outer 10%', () => {
    expect(crossfadeGains(0.95, 'cut').a).toBeCloseTo(0.5);
    expect(crossfadeGains(0.05, 'cut').b).toBeCloseTo(0.5);
  });
  it('clamps', () => {
    expect(crossfadeGains(-1, 'cut')).toEqual({ a: 1, b: 0 });
    expect(crossfadeGains(2, 'cut')).toEqual({ a: 0, b: 1 });
  });
});

describe('deckVolume', () => {
  it('multiplies and rounds to an integer', () => {
    expect(deckVolume(1, 1, 1)).toBe(100);
    expect(deckVolume(0.5, 1, 1)).toBe(50);
    expect(deckVolume(0.5, 0.5, 0.8)).toBe(20);
    expect(deckVolume(0.333, 1, 1)).toBe(33);
  });
  it('clamps inputs', () => {
    expect(deckVolume(2, 2, 2)).toBe(100);
    expect(deckVolume(-1, 1, 1)).toBe(0);
  });
});

describe('platter', () => {
  it('turns 200 degrees per second', () => {
    expect(platterAngle(0)).toBe(0);
    expect(platterAngle(1)).toBe(200);
    expect(platterAngle(1.8)).toBeCloseTo(0);
    expect(platterAngle(2)).toBeCloseTo(40);
  });
  it('honours rate and stays in range', () => {
    expect(platterAngle(1, 0.5)).toBe(100);
    const a = platterAngle(-1);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(360);
    expect(a).toBe(160);
  });
  it('converts degrees back to seconds', () => {
    expect(angleDeltaToSeconds(200)).toBe(1);
    expect(angleDeltaToSeconds(-100)).toBe(-0.5);
  });
});

describe('formatClock', () => {
  it('formats m:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(599.9)).toBe('9:59');
  });
  it('formats negatives', () => {
    expect(formatClock(-65)).toBe('-1:05');
  });
  it('handles non-finite', () => {
    expect(formatClock(NaN)).toBe('0:00');
    expect(formatClock(Infinity)).toBe('0:00');
  });
});

describe('extrapolateTime', () => {
  it('adds elapsed time', () => {
    expect(extrapolateTime(10, 200)).toBeCloseTo(10.2);
  });
  it('caps the coast so a stalled player does not keep the platter turning', () => {
    expect(extrapolateTime(10, 60_000)).toBeCloseTo(10.5);
  });
  it('ignores negative or non-finite elapsed and non-finite base', () => {
    expect(extrapolateTime(10, -50)).toBe(10);
    expect(extrapolateTime(10, NaN)).toBe(10);
    expect(extrapolateTime(NaN, 100)).toBe(0);
  });
});
