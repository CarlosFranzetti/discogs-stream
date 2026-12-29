import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types/track';

interface FakeOpts {
  events: { onAutoplayBlocked: (event: { target: unknown }) => void; onPlaybackRateChange: () => void; onReady: (e: { target: unknown }) => void; onStateChange: (e: { data: number }) => void };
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
  getPlaybackRate = () => 1;
  getAvailablePlaybackRates = () => [0.5, 1, 1.5];
  getVideoUrl = () => 'https://www.youtube.com/watch?v=vid1';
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
  it('blocks transport while loading even after a late pause or end', async () => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => {
      p.emit(2);
      p.emit(0);
      api.toggle();
      api.cuePress();
      api.seek(8);
      api.nudge(0.2);
    });
    expect(hook.result.current[0].status).toBe('loading');
    expect(p.playVideo).not.toHaveBeenCalled();
    expect(p.seekTo).not.toHaveBeenCalled();
    expect(api.canLoad()).toBe(true);
    act(() => { p.emit(5); api.toggle(); });
    expect(p.playVideo).toHaveBeenCalledOnce();
    hook.unmount();
  });

  it.each(['previous', 'invalid', 'unavailable'])('keeps a %s upload reading out of fallback readiness', async mode => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      const api = hook.result.current[1];
      act(() => p.emit(5));
      await act(async () => api.load({ ...track, id: 't2', youtubeId: 'vid2' }));
      if (mode === 'invalid') p.getVideoUrl = () => 'bad url';
      if (mode === 'unavailable') p.getVideoUrl = () => { throw new Error('offline'); };
      p.pauseVideo.mockClear();
      act(() => { p.emit(5); p.emit(1); });
      expect(p.pauseVideo).toHaveBeenCalledOnce();
      expect(hook.result.current[0].status).toBe('loading');
      act(() => { vi.advanceTimersByTime(3000); api.play(); });
      expect(hook.result.current[0]).toMatchObject({ status: 'error', retryable: true, cueConfirmed: false });
      expect(p.playVideo).not.toHaveBeenCalled();
      p.getVideoUrl = () => 'https://www.youtube.com/watch?v=vid2';
      await act(async () => { api.retry(); });
      act(() => p.emit(5));
      expect(hook.result.current[0]).toMatchObject({ status: 'ready', cueConfirmed: true });
      expect(p.playVideo).not.toHaveBeenCalled();
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('allows manual play after a missing CUED without confirming a replacement', async () => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      act(() => { vi.advanceTimersByTime(3000); });
      expect(hook.result.current[0]).toMatchObject({ status: 'ready', cueConfirmed: false });
      expect(p.playVideo).not.toHaveBeenCalled();
      act(() => hook.result.current[1].play());
      expect(p.playVideo).toHaveBeenCalledOnce();
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['play', 'cuePress'] as const)('releases blocked %s without automatic retries', async action => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => { p.emit(5); api[action](); });
    expect(api.canLoad()).toBe(false);
    act(() => p.opts.events.onAutoplayBlocked({ target: p }));
    expect(api.canLoad()).toBe(true);
    expect(hook.result.current[0]).toMatchObject({
      status: 'ready', error: 'Playback blocked. Press Play to retry.', videoId: 'vid1',
    });
    act(() => api.cueRelease());
    expect(p.seekTo).not.toHaveBeenCalled();
    expect(p.playVideo).toHaveBeenCalledOnce();
    expect(p.cueVideoById).toHaveBeenCalledOnce();
    act(() => { api.play(); p.emit(1); });
    expect(hook.result.current[0]).toMatchObject({ status: 'playing', error: null });
    expect(api.canLoad()).toBe(false);
    hook.unmount();
  });

  it('ignores blocked events from another deck or after a preview starts', async () => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => { p.emit(5); api.cuePress(); p.opts.events.onAutoplayBlocked({ target: {} }); });
    expect(api.canLoad()).toBe(false);
    act(() => { p.emit(1); p.opts.events.onAutoplayBlocked({ target: p }); });
    expect(hook.result.current[0]).toMatchObject({ status: 'playing', error: null });
    act(() => api.cueRelease());
    expect(p.seekTo).toHaveBeenCalledOnce();
    hook.unmount();
  });

  it('reads supported and applied rates per upload and clears stale speed', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    expect(hook.result.current[0].speed).toEqual({ current: 1, available: [0.5, 1, 1.5] });
    p.getPlaybackRate = () => 1.5;
    act(() => p.opts.events.onPlaybackRateChange());
    expect(hook.result.current[0].speed?.current).toBe(1.5);
    await act(async () => hook.result.current[1].load({ ...track, youtubeId: 'other' }));
    act(() => p.emit(1));
    expect(hook.result.current[0].speed).toBeUndefined();
    hook.unmount();
  });

  it('keeps the applied speed when the upload rate list fails', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    p.getPlaybackRate = () => 1.25;
    p.getAvailablePlaybackRates = () => { throw Error('Unavailable'); };
    act(() => p.opts.events.onPlaybackRateChange());
    expect(hook.result.current[0].speed).toEqual({ current: 1.25, available: [] });
    hook.unmount();
  });

  it('keeps valid choices without inferring a missing current speed', async () => {
    const { hook, p } = await setup();
    p.getAvailablePlaybackRates = () => [NaN, 0, -1, 1, 1.5, Infinity];
    p.getPlaybackRate = () => { throw Error('Unavailable'); };
    act(() => p.emit(5));
    expect(hook.result.current[0].speed).toEqual({ current: undefined, available: [1, 1.5] });
    p.getPlaybackRate = () => 1;
    act(() => p.emit(1));
    expect(hook.result.current[0].speed).toEqual({ current: 1, available: [1, 1.5] });
    hook.unmount();
  });

  it('keeps playback available when both rate readings fail', async () => {
    const { hook, p } = await setup();
    p.getAvailablePlaybackRates = () => [];
    p.getPlaybackRate = () => NaN;
    act(() => p.emit(5));
    expect(hook.result.current[0].speed).toBeUndefined();
    p.getPlaybackRate = () => { throw Error('Unavailable'); };
    act(() => p.emit(1));
    expect(hook.result.current[0].status).toBe('playing');
    expect(hook.result.current[0].speed).toBeUndefined();
    hook.unmount();
  });

  it('keeps live-load protection when a late CUED follows Play', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    act(() => hook.result.current[1].play());
    act(() => { p.emit(1); p.emit(5); });
    expect(hook.result.current[0].status).toBe('playing');
    expect(hook.result.current[1].canLoad()).toBe(false);
    hook.unmount();
  });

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

  it.each(['cuePress', 'cueRelease', 'play', 'pause', 'seek'] as const)(
    'drops a queued nudge when %s takes priority',
    async command => {
      vi.useFakeTimers();
      const { hook, p } = await setup();
      try {
        const api = hook.result.current[1];
        act(() => {
          p.emit(5);
          if (command === 'cueRelease') api.cuePress();
          if (command !== 'play') p.emit(1);
          p.time = 20;
          api.nudge(0.25);
          api.nudge(-0.25);
        });
        expect(p.seekTo).toHaveBeenCalledTimes(1);
        act(() => {
          if (command === 'seek') api.seek(52);
          else api[command]();
        });
        const calls = p.seekTo.mock.calls.length;
        act(() => { vi.advanceTimersByTime(200); });
        expect(p.seekTo).toHaveBeenCalledTimes(calls);
        if (command === 'cuePress' || command === 'cueRelease') expect(p.time).toBe(0);
        if (command === 'seek') expect(p.time).toBe(52);
      } finally {
        hook.unmount();
        vi.useRealTimers();
      }
    },
  );

  it('still combines uninterrupted nudges after the first seek', async () => {
    vi.useFakeTimers();
    const { hook, p } = await setup();
    try {
      const api = hook.result.current[1];
      act(() => {
        p.emit(1);
        p.time = 20;
        api.nudge(0.25);
        api.nudge(-0.25);
        api.nudge(-0.25);
        vi.advanceTimersByTime(200);
      });
      expect(p.seekTo).toHaveBeenCalledTimes(2);
      expect(p.time).toBe(19.75);
    } finally {
      hook.unmount();
      vi.useRealTimers();
    }
  });

  it.each(['seek', 'nudge', 'cue return'])('re-pauses early and delayed starts after %s', async command => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      const api = hook.result.current[1];
      act(() => {
        p.emit(5);
        if (command === 'seek') api.seek(30);
        else if (command === 'nudge') api.nudge(0.25);
        else { p.emit(1); p.time = 30; api.cuePress(); }
      });
      expect(p.seekTo).toHaveBeenCalledOnce();
      p.pauseVideo.mockClear();
      act(() => {
        p.emit(1);
        p.emit(2);
        vi.advanceTimersByTime(1500);
        p.emit(1);
      });
      expect(p.pauseVideo).toHaveBeenCalledTimes(2);
      expect(hook.result.current[0].status).toBe('paused');
      expect(api.canLoad()).toBe(true);
      act(() => { api.play(); p.emit(1); });
      expect(hook.result.current[0].status).toBe('playing');
      expect(api.canLoad()).toBe(false);
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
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

  it.each([false, true])('handles library preview end with Play latch %s', async latch => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => {
      p.emit(5);
      p.time = 190;
      api.cuePress();
      api.cueRelease();
      api.cuePress();
      p.emit(1);
      if (latch) api.toggle();
      p.time = p.duration;
      p.emit(0);
      api.cueRelease();
    });
    expect(hook.result.current[0]).toMatchObject({
      status: latch ? 'ended' : 'paused', time: latch ? 200 : 190, cue: 190,
    });
    if (latch) {
      expect(p.seekTo).not.toHaveBeenCalled();
    } else {
      expect(p.seekTo).toHaveBeenCalledOnce();
      expect(p.seekTo).toHaveBeenCalledWith(190, true);
      p.pauseVideo.mockClear();
      act(() => p.emit(1));
      expect(p.pauseVideo).toHaveBeenCalledOnce();
      expect(api.canLoad()).toBe(true);
      act(() => { api.play(); p.emit(1); });
      expect(api.canLoad()).toBe(false);
    }
    hook.unmount();
  });

  it('Play pressed during a CUE hold latches: the deck keeps playing after release', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    act(() => hook.result.current[1].cuePress()); // at the cue point: preview
    act(() => p.emit(1));
    p.pauseVideo.mockClear();
    act(() => hook.result.current[1].toggle());
    expect(p.pauseVideo).not.toHaveBeenCalled();
    act(() => hook.result.current[1].cueRelease());
    expect(p.pauseVideo).not.toHaveBeenCalled();
    expect(hook.result.current[0].status).toBe('playing');
  });

  it.each(['cancel', 'release', 'timeout', 'blocked'] as const)(
    're-pauses late PLAYING after %s until a fresh deck start',
    async reason => {
      vi.useFakeTimers();
      try {
        const { hook, p } = await setup();
        const api = hook.result.current[1];
        act(() => {
          p.emit(5);
          if (reason === 'release') {
            api.cuePress();
            p.emit(3);
            api.cueRelease();
          } else {
            api.play();
            if (reason === 'cancel') { p.emit(3); api.toggle(); }
            if (reason === 'blocked') p.opts.events.onAutoplayBlocked({ target: p });
          }
          vi.advanceTimersByTime(5000);
          p.emit(2);
        });
        p.pauseVideo.mockClear();
        act(() => p.emit(1));
        expect(p.pauseVideo).toHaveBeenCalledOnce();
        expect(hook.result.current[0].status).toBe('paused');
        expect(api.canLoad()).toBe(true);
        act(() => {
          if (reason === 'release') api.cuePress();
          else api.play();
          p.emit(1);
        });
        expect(p.playVideo).toHaveBeenCalledTimes(2);
        expect(p.pauseVideo).toHaveBeenCalledOnce();
        expect(hook.result.current[0].status).toBe('playing');
        expect(api.canLoad()).toBe(false);
        hook.unmount();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('blocks load and eject during a buffering CUE until release', async () => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => { p.emit(5); api.cuePress(); p.emit(3); p.emit(5); });
    expect(p.playVideo).toHaveBeenCalledOnce();
    expect(api.canLoad()).toBe(false);
    act(() => api.eject());
    await act(async () => api.load({ ...track, id: 't2' }));
    expect(p.stopVideo).not.toHaveBeenCalled();
    expect(hook.result.current[0].track?.id).toBe('t1');
    act(() => api.cueRelease());
    expect(p.pauseVideo).toHaveBeenCalled();
    expect(api.canLoad()).toBe(true);
    act(() => api.eject());
    expect(p.stopVideo).toHaveBeenCalledOnce();
  });

  it('keeps a buffering CUE protected when Play latches before release', async () => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => { p.emit(5); api.cuePress(); p.emit(3); api.toggle(); api.cueRelease(); api.eject(); });
    expect(p.stopVideo).not.toHaveBeenCalled();
    expect(api.canLoad()).toBe(false);
    act(() => p.emit(1));
    expect(api.canLoad()).toBe(false);
    act(() => p.emit(2));
    expect(api.canLoad()).toBe(true);
  });

  it.each(['play', 'cuePress'] as const)('ignores movement while %s starts without delaying it until playback', async start => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      const api = hook.result.current[1];
      act(() => {
        p.emit(5);
        api[start]();
        api.seek(10);
        api.nudge(0.2);
        p.emit(3);
        api.seek(30);
        api.nudge(-0.2);
      });
      expect(p.pauseVideo).not.toHaveBeenCalled();
      expect(p.seekTo).not.toHaveBeenCalled();
      expect(api.canLoad()).toBe(false);
      act(() => { p.emit(1); vi.advanceTimersByTime(250); });
      expect(p.seekTo).not.toHaveBeenCalled();
      expect(hook.result.current[0].status).toBe('playing');
      act(() => { api.seek(12); api.nudge(0.2); });
      expect(p.seekTo).toHaveBeenLastCalledWith(12.2, true);
      act(() => {
        if (start === 'cuePress') api.cueRelease();
        else api.pause();
      });
      expect(p.pauseVideo).toHaveBeenCalledTimes(1);
      if (start === 'cuePress') expect(p.time).toBe(0);
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts as live from the Play press, before the player reports playing', async () => {
    const { hook, p } = await setup();
    act(() => p.emit(5));
    act(() => hook.result.current[1].play());
    expect(hook.result.current[1].canLoad()).toBe(false);
    await act(async () => {
      await hook.result.current[1].load({ ...track, id: 't2' });
    });
    expect(hook.result.current[0].track?.id).toBe('t1');
    // Pausing releases it again.
    act(() => hook.result.current[1].pause());
    expect(hook.result.current[1].canLoad()).toBe(true);
  });

  it.each(['play', 'cuePress'] as const)('protects confirmed buffering after %s until cancellation', async start => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      const api = hook.result.current[1];
      act(() => {
        p.emit(5);
        api[start]();
        p.emit(3);
        if (start === 'cuePress') { api.toggle(); api.cueRelease(); }
        vi.advanceTimersByTime(10000);
        api.eject();
      });
      await act(async () => api.load({ ...track, id: 'replacement' }));
      expect(hook.result.current[0]).toMatchObject({ bufferingPlay: true, track: { id: 't1' } });
      expect(api.canLoad()).toBe(false);
      expect(p.stopVideo).not.toHaveBeenCalled();
      expect(p.playVideo).toHaveBeenCalledOnce();
      act(() => api.toggle());
      expect(p.pauseVideo).toHaveBeenCalled();
      expect(api.canLoad()).toBe(true);
      expect(hook.result.current[0].bufferingPlay).toBe(false);
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores unsolicited buffering and clears pending status when playback begins', async () => {
    const { hook, p } = await setup();
    const api = hook.result.current[1];
    act(() => { p.emit(5); p.emit(3); });
    expect(api.canLoad()).toBe(true);
    act(() => { api.play(); p.emit(3); p.emit(1); });
    expect(hook.result.current[0]).toMatchObject({ status: 'playing', bufferingPlay: false });
    expect(api.canLoad()).toBe(false);
    hook.unmount();
  });

  it('cancels an unanswered start without another Play or a stale timeout', async () => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      const api = hook.result.current[1];
      act(() => { p.emit(5); api.toggle(); });
      expect(hook.result.current[0]).toMatchObject({ bufferingPlay: true, status: 'ready' });
      expect(api.canLoad()).toBe(false);
      act(() => { api.toggle(); vi.advanceTimersByTime(4100); });
      expect(p.playVideo).toHaveBeenCalledOnce();
      expect(p.pauseVideo).toHaveBeenCalledOnce();
      expect(api.canLoad()).toBe(true);
      expect(hook.result.current[0]).toMatchObject({ bufferingPlay: false, error: null });
      hook.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a Play press the player never answers does not lock the deck for good', async () => {
    vi.useFakeTimers();
    try {
      const { hook, p } = await setup();
      act(() => p.emit(5));
      act(() => hook.result.current[1].play());
      expect(hook.result.current[1].canLoad()).toBe(false);
      act(() => { vi.advanceTimersByTime(4100); });
      expect(p.pauseVideo).toHaveBeenCalledOnce();
      expect(hook.result.current[0]).toMatchObject({ bufferingPlay: false, error: 'No response. Press Play to retry.' });
      expect(hook.result.current[1].canLoad()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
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
