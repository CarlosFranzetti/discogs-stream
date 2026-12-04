import { describe, expect, it } from 'vitest';
import { cuePressAction, deckKeyForCode, isTypingTarget, planDeckError } from './deckLogic';

describe('cuePressAction', () => {
  it('returns to cue while playing', () => {
    expect(cuePressAction('playing', 30, 5)).toBe('return');
  });
  it('sets the cue when paused away from it', () => {
    expect(cuePressAction('paused', 30, 5)).toBe('set');
    expect(cuePressAction('ready', 12, 0)).toBe('set');
  });
  it('previews when paused at the cue point', () => {
    expect(cuePressAction('paused', 5.05, 5)).toBe('preview');
    expect(cuePressAction('ready', 0, 0)).toBe('preview');
  });
  it('does nothing on an unusable deck', () => {
    for (const s of ['empty', 'resolving', 'loading', 'error'] as const) expect(cuePressAction(s, 0, 0)).toBe('none');
  });
  it('does not store the end of a finished track as the cue', () => {
    expect(cuePressAction('ended', 200, 5)).toBe('none');
    expect(cuePressAction('ended', 5, 5)).toBe('preview');
  });
});

const base = {
  code: 101,
  status: 'loading' as const,
  videoId: 'v1',
  cuedId: 'v1',
  fallbacksUsed: 0,
  maxFallbacks: 2,
  retriedSameId: false,
};

describe('planDeckError', () => {
  it('falls back to another upload for unplayable videos', () => {
    expect(planDeckError(base)).toBe('fallback');
  });
  it('stops after the fallback budget', () => {
    expect(planDeckError({ ...base, fallbacksUsed: 2 })).toBe('fail');
  });
  it('ignores errors on an empty, resolving or errored deck', () => {
    for (const status of ['empty', 'resolving', 'error'] as const) expect(planDeckError({ ...base, status })).toBe('ignore');
  });
  it('ignores an error that cannot belong to the cued video', () => {
    expect(planDeckError({ ...base, cuedId: 'old' })).toBe('ignore');
    expect(planDeckError({ ...base, cuedId: null })).toBe('ignore');
  });
  it('never swaps the upload mid-playback', () => {
    expect(planDeckError({ ...base, status: 'playing' })).toBe('fail');
  });
  it('retries the same id once for code 5', () => {
    expect(planDeckError({ ...base, code: 5 })).toBe('retry-same');
    expect(planDeckError({ ...base, code: 5, retriedSameId: true })).toBe('fail');
  });
});

describe('deckKeyForCode', () => {
  it('maps physical keys', () => {
    expect(deckKeyForCode('KeyQ')).toBe('playA');
    expect(deckKeyForCode('KeyL')).toBe('cueB');
    expect(deckKeyForCode('KeyZ')).toBeNull();
  });
});

describe('isTypingTarget', () => {
  const input = (type: string) => {
    const el = document.createElement('input');
    el.type = type;
    return el;
  };
  it('treats text-like inputs, textarea and select as typing', () => {
    expect(isTypingTarget(input('text'))).toBe(true);
    expect(isTypingTarget(input('search'))).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(document.createElement('select'))).toBe(true);
  });
  it('does not treat a range slider or checkbox as typing', () => {
    expect(isTypingTarget(input('range'))).toBe(false);
    expect(isTypingTarget(input('checkbox'))).toBe(false);
  });
  it('detects contenteditable', () => {
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    expect(isTypingTarget(div)).toBe(true);
  });
  it('handles null and non-elements', () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(window)).toBe(false);
  });
});
