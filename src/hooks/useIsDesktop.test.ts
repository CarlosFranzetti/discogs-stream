import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESKTOP_MIN_WIDTH, useIsDesktop } from './useIsDesktop';

function mockMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const mql = {
    get matches() { return matches; },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    set(next: boolean) {
      matches = next;
      listeners.forEach((fn) => fn());
    },
  };
}

describe('useIsDesktop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the same breakpoint the layout CSS uses', () => {
    const media = mockMatchMedia(true);
    renderHook(() => useIsDesktop());
    expect(media.matchMedia).toHaveBeenCalledWith(`(min-width: ${DESKTOP_MIN_WIDTH}px)`);
    expect(DESKTOP_MIN_WIDTH).toBe(1024);
  });

  it('follows the media query in both directions and cleans up', () => {
    const media = mockMatchMedia(false);
    const hook = renderHook(() => useIsDesktop());
    expect(hook.result.current).toBe(false);
    act(() => media.set(true));
    expect(hook.result.current).toBe(true);
    act(() => media.set(false));
    expect(hook.result.current).toBe(false);
    hook.unmount();
    expect(media.listeners.size).toBe(0);
  });
});
