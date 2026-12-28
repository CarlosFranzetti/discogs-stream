import { VideoVisibility, requestVideoPlay } from '@/lib/videoVisibility';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { YouTubePlayer } from './YouTubePlayer';
import { loadYouTubeApi } from '@/lib/youtubeApi';

vi.mock('@/lib/youtubeApi', () => ({ loadYouTubeApi: vi.fn() }));

type Events = NonNullable<YT.PlayerOptions['events']>;

interface FakePlayer {
  opts: YT.PlayerOptions;
  loads: string[];
  plays: number;
  stops: number;
  destroyed: boolean;
  becomeReady: () => void;
  [k: string]: unknown;
}

let players: FakePlayer[];

function installFakeYT() {
  players = [];
  (window as unknown as { YT: unknown }).YT = {
    Player: function (this: unknown, _el: unknown, opts: YT.PlayerOptions) {
      // Like the real widget: only destroy() exists until the iframe is ready.
      const p: FakePlayer = {
        opts,
        loads: [],
        plays: 0,
        stops: 0,
        destroyed: false,
        destroy() { p.destroyed = true; },
        becomeReady() {
          Object.assign(p, {
            unMute() {},
            setVolume() {},
            pauseVideo() {},
            loadVideoById(id: string) { p.loads.push(id); },
            playVideo() { p.plays += 1; },
            stopVideo() { p.stops += 1; },
          });
          (opts.events as Events).onReady!({ target: p as unknown as YT.Player, data: 0 });
        },
      };
      players.push(p);
      return p;
    },
  };
}

const mockLoader = vi.mocked(loadYouTubeApi);

function baseProps() {
  return {
    videoId: '',
    isPlaying: true,
    showVideo: false,
    playerRef: { current: null } as React.MutableRefObject<YT.Player | null>,
    onReady: () => {},
    onStateChange: () => {},
  };
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('YouTubePlayer', () => {
  beforeEach(() => {
    installFakeYT();
    mockLoader.mockReset();
    mockLoader.mockImplementation(() => Promise.resolve(window.YT as unknown as typeof YT));
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { YT?: unknown }).YT;
  });

  it.each([true, false])('defers hidden starts and honors playing=%s on return', async playing => {
    const props = baseProps();
    const view = (visible: boolean, play: boolean) => (
      <VideoVisibility.Provider value={visible}>
        <YouTubePlayer {...props} videoId="a" isPlaying={play} />
      </VideoVisibility.Provider>
    );
    const { rerender } = render(view(true, false));
    await flush();
    rerender(view(false, true));
    act(() => players[0].becomeReady());
    requestVideoPlay(props.playerRef.current);
    expect(players[0].plays).toBe(0);
    rerender(view(false, playing));
    rerender(view(true, playing));
    expect(players[0].plays).toBe(playing ? 1 : 0);
    rerender(view(false, playing));
    rerender(view(true, playing));
    expect(players[0].plays).toBe(playing ? 1 : 0);
    expect(players).toHaveLength(1);
  });

  it('cues a changed selection without autoplay while paused', async () => {
    const props = { ...baseProps(), isPlaying: false };
    const { rerender } = render(<YouTubePlayer {...props} videoId="a" />);
    await flush();
    const cue = vi.fn();
    players[0].cueVideoById = cue;
    act(() => players[0].becomeReady());
    rerender(<YouTubePlayer {...props} videoId="b" />);
    expect(cue).toHaveBeenCalledWith('b');
    expect(players[0].loads).toEqual([]);
    expect(players[0].plays).toBe(0);
  });

  it('calls the handlers of the latest render, not the ones from mount', async () => {
    const e1 = vi.fn(), e2 = vi.fn(), s1 = vi.fn(), s2 = vi.fn(), r1 = vi.fn(), r2 = vi.fn();
    const props = baseProps();
    const { rerender } = render(<YouTubePlayer {...props} videoId="a" onError={e1} onStateChange={s1} onReady={r1} />);
    await flush();
    rerender(<YouTubePlayer {...props} videoId="a" onError={e2} onStateChange={s2} onReady={r2} />);
    const events = players[0].opts.events as Events;
    events.onError!({ data: 150 } as YT.PlayerEvent);
    events.onStateChange!({ data: 0 } as YT.PlayerEvent);
    act(() => players[0].becomeReady());
    expect(e1).not.toHaveBeenCalled();
    expect(s1).not.toHaveBeenCalled();
    expect(r1).not.toHaveBeenCalled();
    expect(e2).toHaveBeenCalledWith(150);
    expect(s2).toHaveBeenCalledWith(0);
    expect(r2).toHaveBeenCalledTimes(1);
  });

  it('loads an id that arrived before onReady, exactly once', async () => {
    const props = baseProps();
    const { rerender } = render(<YouTubePlayer {...props} videoId="" />);
    await flush();
    expect(players).toHaveLength(1);
    expect(players[0].opts.videoId).toBeUndefined();
    rerender(<YouTubePlayer {...props} videoId="resolved123" />);
    expect(players[0].loads).toEqual([]); // not callable yet
    act(() => players[0].becomeReady());
    expect(players[0].loads).toEqual(['resolved123']);
    rerender(<YouTubePlayer {...props} videoId="resolved123" />);
    expect(players[0].loads).toEqual(['resolved123']);
    expect(players).toHaveLength(1);
  });

  it('does not reload an unchanged id on re-render, and loads a changed one', async () => {
    const props = baseProps();
    const { rerender } = render(<YouTubePlayer {...props} videoId="a" />);
    await flush();
    expect(players[0].opts.videoId).toBe('a');
    act(() => players[0].becomeReady());
    expect(players[0].loads).toEqual([]); // created with it; already the loaded video
    rerender(<YouTubePlayer {...props} videoId="a" onError={() => {}} />);
    rerender(<YouTubePlayer {...props} videoId="a" isPlaying={false} />);
    expect(players[0].loads).toEqual([]);
    rerender(<YouTubePlayer {...props} videoId="b" />);
    expect(players[0].loads).toEqual(['b']);
    expect(players[0].stops).toBe(0);
    expect(players).toHaveLength(1);
  });

  it('an empty id stops the video once, and the same id asked for again is loaded afresh', async () => {
    const props = baseProps();
    const { rerender } = render(<YouTubePlayer {...props} videoId="a" />);
    await flush();
    act(() => players[0].becomeReady());
    rerender(<YouTubePlayer {...props} videoId="" />);
    rerender(<YouTubePlayer {...props} videoId="" onError={() => {}} />);
    expect(players[0].stops).toBe(1);
    expect(players[0].loads).toEqual([]);
    rerender(<YouTubePlayer {...props} videoId="a" />);
    expect(players[0].loads).toEqual(['a']);
    expect(players).toHaveLength(1);
  });

  it('an empty id before anything was loaded stops nothing', async () => {
    render(<YouTubePlayer {...baseProps()} videoId="" />);
    await flush();
    act(() => players[0].becomeReady());
    expect(players[0].stops).toBe(0);
  });

  it('creates no player when unmounted before the API resolves', async () => {
    let resolve!: (v: typeof YT) => void;
    mockLoader.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const props = baseProps();
    const { unmount } = render(<YouTubePlayer {...props} videoId="a" />);
    unmount();
    resolve(window.YT as unknown as typeof YT);
    await flush();
    expect(players).toHaveLength(0);
    expect(props.playerRef.current).toBeNull();
  });

  it('still ends with one player when YT exists but YT.Player is not defined yet', async () => {
    vi.useFakeTimers();
    const realYT = window.YT as unknown as { Player: unknown };
    (window as unknown as { YT: unknown }).YT = { loading: 1 };
    mockLoader.mockImplementation(() => Promise.resolve(window.YT as unknown as typeof YT));
    const props = baseProps();
    render(<YouTubePlayer {...props} videoId="a" />);
    await act(async () => { await Promise.resolve(); });
    expect(players).toHaveLength(0);
    (window as unknown as { YT: unknown }).YT = realYT;
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(players).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(players).toHaveLength(1);
  });

  it('retries with backoff after a loader rejection and never makes two players', async () => {
    vi.useFakeTimers();
    mockLoader
      .mockImplementationOnce(() => Promise.reject(new Error('script error')))
      .mockImplementationOnce(() => Promise.reject(new Error('script error')))
      .mockImplementation(() => Promise.resolve(window.YT as unknown as typeof YT));
    render(<YouTubePlayer {...baseProps()} videoId="a" />);
    await act(async () => { await Promise.resolve(); });
    expect(players).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); }); // 1st retry fails
    expect(players).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); }); // 2nd retry succeeds
    expect(players).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(players).toHaveLength(1);
  });

  it('stops retrying after unmount', async () => {
    vi.useFakeTimers();
    mockLoader.mockImplementation(() => Promise.reject(new Error('x')));
    const { unmount } = render(<YouTubePlayer {...baseProps()} videoId="a" />);
    await act(async () => { await Promise.resolve(); });
    unmount();
    const calls = mockLoader.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(mockLoader.mock.calls.length).toBe(calls);
    expect(players).toHaveLength(0);
  });
});
