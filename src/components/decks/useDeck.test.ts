import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types/track';

interface FakeOpts {
  events: { onReady: (e: { target: unknown }) => void; onStateChange: (e: { data: number }) => void };
}

const players: FakePlayer[] = [];
let loaderImpl: () => Promise<unknown>;

class FakePlayer {
  time = 0;
  duration = 200;
  cueVideoById = vi.fn();
  playVideo = vi.fn();
  pauseVideo = vi.fn();
  stopVideo = vi.fn();
  seekTo = vi.fn((t: number) => {
    this.time = t;
  });
  getCurrentTime = () => this.time;
  getDuration = () => this.duration;
  setVolume = vi.fn();
  unMute = vi.fn();
  destroy = vi.fn();
  constructor(
    _el: unknown,
    public opts: FakeOpts,
  ) {
    players.push(this);
    queueMicrotask(() => opts.events.onReady({ target: this }));
  }
  emit(code: number) {
    this.opts.events.onStateChange({ data: code });
  }
}

vi.mock('@/lib/youtubeApi', () => ({ loadYouTubeApi: () => loaderImpl() }));

import { useDeck } from './useDeck';

const track = { id: 't1', title: 'T', artist: 'A', youtubeId: 'vid1', duration: 0 } as unknown as Track;

async function setup() {
  const hook = renderHook(() => useDeck({ resolveVideoId: async () => null }));
  act(() => hook.result.current[1].mountRef(document.createElement('div')));
  await act(async () => {
    await hook.result.current[1].load(track);
  });
  const p = players[players.length - 1];
  return { hook, p };
}

beforeEach(() => {
  players.length = 0;
  loaderImpl = async () => ({ Player: FakePlayer });
});

describe('useDeck', () => {
  it('reads the real duration, not the Discogs one', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    expect(hook.result.current[0].duration).toBe(200);
  });

  it('refuses to load over a playing deck and does not touch the player', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(1));
    expect(hook.result.current[0].status).toBe('playing');
    expect(hook.result.current[1].canLoad()).toBe(false);
    p.pauseVideo.mockClear();
    await act(async () => {
      await hook.result.current[1].load({ ...track, id: 't2' });
    });
    expect(hook.result.current[0].track?.id).toBe('t1');
    expect(p.pauseVideo).not.toHaveBeenCalled();
  });

  it('does not eject a playing deck', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(1));
    act(() => hook.result.current[1].eject());
    expect(hook.result.current[0].track?.id).toBe('t1');
    expect(p.stopVideo).not.toHaveBeenCalled();
  });

  it('CUE: sets the cue paused, returns and pauses while playing', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    p.time = 42;
    act(() => hook.result.current[1].cuePress());
    expect(hook.result.current[0].cue).toBe(42);

    act(() => p.emit(1));
    p.time = 90;
    p.pauseVideo.mockClear();
    act(() => hook.result.current[1].cuePress());
    expect(p.seekTo).toHaveBeenLastCalledWith(42, true);
    expect(p.pauseVideo).toHaveBeenCalled();
  });

  it('CUE hold at the cue point previews, release returns paused', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    p.time = 10;
    act(() => hook.result.current[1].cuePress());
    act(() => hook.result.current[1].cueRelease());
    p.playVideo.mockClear();
    act(() => hook.result.current[1].cuePress());
    expect(p.playVideo).toHaveBeenCalledTimes(1);
    act(() => p.emit(1));
    p.time = 13;
    act(() => hook.result.current[1].cueRelease());
    expect(p.seekTo).toHaveBeenLastCalledWith(10, true);
    expect(p.pauseVideo).toHaveBeenCalled();
  });

  it('shows a retryable error when the API never loads, and retry works', async () => {
    loaderImpl = () => Promise.reject(new Error('blocked'));
    const { hook } = await setup();
    expect(hook.result.current[0].status).toBe('error');
    expect(hook.result.current[0].retryable).toBe(true);
    loaderImpl = async () => ({ Player: FakePlayer });
    await act(async () => {
      hook.result.current[1].retry();
      await Promise.resolve();
    });
    expect(hook.result.current[0].status).toBe('loading');
  });
});
