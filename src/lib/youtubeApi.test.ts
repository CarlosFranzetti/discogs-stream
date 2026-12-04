import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Loader = typeof import('./youtubeApi');

async function freshLoader(): Promise<Loader> {
  vi.resetModules();
  return import('./youtubeApi');
}

function scripts(): HTMLScriptElement[] {
  return Array.from(document.getElementsByTagName('script')).filter((s) =>
    s.src.includes('youtube.com/iframe_api'),
  );
}

const win = window as unknown as { YT?: unknown; onYouTubeIframeAPIReady?: () => void };

describe('loadYouTubeApi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    delete win.YT;
    delete win.onYouTubeIframeAPIReady;
    scripts().forEach((s) => s.remove());
  });

  afterEach(() => {
    vi.useRealTimers();
    delete win.YT;
    delete win.onYouTubeIframeAPIReady;
    scripts().forEach((s) => s.remove());
  });

  it('resolves when YT.Player appears', async () => {
    const { loadYouTubeApi } = await freshLoader();
    const p = loadYouTubeApi();
    expect(scripts()).toHaveLength(1);
    const yt = { Player: function Player() {} };
    win.YT = yt;
    await vi.advanceTimersByTimeAsync(150);
    await expect(p).resolves.toBe(yt);
  });

  it('shares one attempt between concurrent callers', async () => {
    const { loadYouTubeApi } = await freshLoader();
    const a = loadYouTubeApi();
    const b = loadYouTubeApi();
    expect(a).toBe(b);
    expect(scripts()).toHaveLength(1);
    win.YT = { Player: function Player() {} };
    win.onYouTubeIframeAPIReady?.();
    await expect(a).resolves.toBeDefined();
  });

  it('rejects when the script errors', async () => {
    const { loadYouTubeApi } = await freshLoader();
    const p = loadYouTubeApi();
    const assertion = expect(p).rejects.toThrow(/failed to load/);
    scripts()[0].dispatchEvent(new Event('error'));
    await assertion;
    expect(scripts()).toHaveLength(0);
  });

  it('rejects on timeout and stops polling', async () => {
    const { loadYouTubeApi, YT_API_TIMEOUT_MS } = await freshLoader();
    const p = loadYouTubeApi();
    const assertion = expect(p).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(YT_API_TIMEOUT_MS + 1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('retries with a fresh script tag after a rejection', async () => {
    const { loadYouTubeApi } = await freshLoader();
    const first = loadYouTubeApi();
    const rejected = expect(first).rejects.toThrow();
    scripts()[0].dispatchEvent(new Event('error'));
    await rejected;

    const second = loadYouTubeApi();
    expect(second).not.toBe(first);
    expect(scripts()).toHaveLength(1);
    const yt = { Player: function Player() {} };
    win.YT = yt;
    await vi.advanceTimersByTimeAsync(150);
    await expect(second).resolves.toBe(yt);
  });
});
