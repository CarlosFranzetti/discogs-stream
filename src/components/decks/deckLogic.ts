/** Pure transport and keyboard decisions for the decks (no player, no React). */

export type DeckStatusLike = 'empty' | 'resolving' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';

/** How close the playhead must be to the cue point to count as "at the cue". */
export const CUE_EPSILON_SECONDS = 0.15;

export type CuePressAction = 'return' | 'set' | 'preview' | 'none';

/**
 * CDJ cue: while playing, return to the cue point and pause; while paused away
 * from the cue point, store the playhead as the new cue; while paused at the
 * cue point, preview (play until release).
 */
export function cuePressAction(status: DeckStatusLike, time: number, cue: number, tolerance = CUE_EPSILON_SECONDS): CuePressAction {
  if (status === 'empty' || status === 'resolving' || status === 'loading' || status === 'error') return 'none';
  if (status === 'playing') return 'return';
  if (!Number.isFinite(time)) return 'none';
  const atCue = Math.abs(time - cue) <= tolerance;
  // A finished track has nothing useful to store as a cue (the playhead is at the end).
  if (status === 'ended') return atCue ? 'preview' : 'none';
  return atCue ? 'preview' : 'set';
}

export type DeckErrorPlan = 'ignore' | 'retry-same' | 'fallback' | 'fail';

const UNPLAYABLE_CODES = [2, 100, 101, 150];

/**
 * What to do with a player error. Errors that cannot belong to the video the
 * deck last cued (stale, or the deck is empty/resolving/errored) are ignored;
 * a deck that is already playing is never swapped to another upload.
 */
export function planDeckError(input: {
  code: number;
  status: DeckStatusLike;
  videoId: string | null;
  cuedId: string | null;
  fallbacksUsed: number;
  maxFallbacks: number;
  retriedSameId: boolean;
}): DeckErrorPlan {
  const { code, status, videoId, cuedId, fallbacksUsed, maxFallbacks, retriedSameId } = input;
  if (status === 'empty' || status === 'resolving' || status === 'error') return 'ignore';
  if (!videoId || cuedId !== videoId) return 'ignore';
  const midPlayback = status === 'playing' || status === 'paused';
  if (midPlayback) return 'fail';
  if (code === 5) return retriedSameId ? 'fail' : 'retry-same';
  if (UNPLAYABLE_CODES.includes(code) && fallbacksUsed < maxFallbacks) return 'fallback';
  return 'fail';
}

export type DeckKey = 'playA' | 'playB' | 'cueA' | 'cueB';

const KEY_BY_CODE: Record<string, DeckKey> = {
  KeyQ: 'playA',
  KeyP: 'playB',
  KeyA: 'cueA',
  KeyL: 'cueB',
};

export function deckKeyForCode(code: string): DeckKey | null {
  return KEY_BY_CODE[code] ?? null;
}

const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'number', 'password', 'url', 'tel', ''];

/** Only elements that take typed text swallow the deck keys; a focused slider or button does not. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || el.getAttribute('type') || '').toLowerCase();
    return TEXT_INPUT_TYPES.includes(type);
  }
  if (el.isContentEditable === true) return true;
  const ce = el.getAttribute('contenteditable');
  return ce === '' || ce === 'true' || ce === 'plaintext-only';
}

export const DECK_PLAYING_NOTICE = (deck: string) => `Deck ${deck} is playing. Pause it to load another track.`;
