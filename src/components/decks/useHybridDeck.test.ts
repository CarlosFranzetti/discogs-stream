import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { crossfadeGains, deckVolume } from '@/lib/mixer';
import { useHybridDeck } from './useHybridDeck';

import type { Track } from '@/types/track';

let emitState: (code: number) => void;
let videoUrl: string;
const cueVideo = vi.fn();
const pauseVideo = vi.fn();
const playVideo = vi.fn();
vi.mock('@/lib/youtubeApi', () => ({
  loadYouTubeApi: async () => ({
    Player: class {
      getVideoUrl = () => videoUrl;
      cueVideoById = cueVideo;
      pauseVideo = pauseVideo;
      playVideo = playVideo;
      constructor(_host: unknown, { events }: { events: {
        onReady: (e: { target: unknown }) => void;
        onStateChange: (e: { data: number }) => void;
      } }) {
        emitState = code => events.onStateChange({ data: code });
        queueMicrotask(() => events.onReady({ target: this }));
      }
    },
  }),
}));
const libraryTrack = { id: 'library', title: 'Test', youtubeId: 'example' } as Track;

const players: FakeAudio[] = [];
class FakeAudio {
  constructor() { players.push(this); }
  currentTime = 0;
  duration = 180;
  volume = 1;
  playbackRate = 1;
  preservesPitch = true;
  paused = true;
  ondurationchange = () => {};
  onratechange = () => {};
  ended = false;
  onended = () => {};
  onpause = () => {};
  onplay = () => {};
  oncanplay = () => {};
  onloadedmetadata = () => {};
  onerror = () => {};
  pause = vi.fn();
  play = vi.fn(async () => {});
  load = vi.fn();
  removeAttribute = vi.fn();
}
const revoke = vi.fn();
beforeEach(() => {
  videoUrl = 'https://www.youtube.com/watch?v=example';
  players.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:track-' + players.length;
    static revokeObjectURL = revoke;
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function deck(name = 'a.wav') {
  const hook = renderHook(() => useHybridDeck({ resolveVideoId: async () => null }));
  const api = hook.result.current[1];
  act(() => api.loadFile(new File([], name)));
  const player = players[players.length - 1];
  act(() => player.onloadedmetadata());
  return { ...hook, api, player };
}

it('updates the local timeline without interrupting playback or moving a valid cue', () => {
  const { api, result, player, unmount } = deck();
  act(() => { api.seek(20); api.cuePress(); api.play(); });
  player.currentTime = 32;
  player.duration = 240;
  act(() => player.ondurationchange());
  expect(result.current[0]).toMatchObject({ duration: 240, time: 32, cue: 20, status: 'playing' });
  expect(api.canLoad()).toBe(false);
  expect(player.pause).not.toHaveBeenCalled();
  unmount();
});

it('resets an unreachable cue when the browser shortens a file', () => {
  const { api, result, player, unmount } = deck();
  act(() => { api.seek(170); api.cuePress(); });
  player.duration = 160;
  act(() => player.ondurationchange());
  expect(result.current[0]).toMatchObject({ duration: 160, time: 160, cue: 0 });
  unmount();
});

it('ignores invalid duration changes and callbacks from replaced files', () => {
  const { api, result, player, unmount } = deck();
  player.duration = NaN;
  act(() => { player.ondurationchange(); api.nudge(0.02); });
  expect(player.currentTime).toBe(0);
  expect(result.current[0].duration).toBe(180);
  act(() => { api.loadFile(new File([], 'new.wav')); players[1].oncanplay(); });
  player.duration = 60;
  act(() => player.ondurationchange());
  expect(result.current[0]).toMatchObject({ duration: 180, track: { title: 'new.wav' } });
  unmount();
});

it('plays two independent decks with bounded vinyl pitch and mixer gain', () => {
  const a = deck();
  const b = deck('b.wav');
  const gains = crossfadeGains(1, 'smooth');
  act(() => {
    a.api.play(); b.api.play();
    a.api.setPitch(-12); b.api.setPitch(8);
    a.api.setVolume(deckVolume(1, gains.a, 0.8));
    b.api.setVolume(deckVolume(0.5, gains.b, 0.8));
  });
  expect(a.player.play).toHaveBeenCalledOnce();
  expect(b.player.play).toHaveBeenCalledOnce();
  expect(a.player.volume).toBe(0);
  expect(b.player.volume).toBe(0.4);
  expect(a.player.preservesPitch).toBe(false);
  expect(a.player.playbackRate).toBeCloseTo(0.92);
  expect(b.player.playbackRate).toBeCloseTo(1.08);
  act(() => a.api.setPitch(0));
  expect(a.player.playbackRate).toBe(1);
  expect(b.player.playbackRate).toBeCloseTo(1.08);
  a.unmount(); b.unmount();
});

it.each(['missing', 'ignored', 'rejected'])('retains speed control when pitch correction is %s', mode => {
  const { api, result, unmount } = deck();
  act(() => api.loadFile(new File([], 'next.wav')));
  const next = players[1];
  Object.defineProperty(next, 'preservesPitch', {
    get: () => mode === 'missing' ? undefined : true,
    set: () => { if (mode === 'rejected') throw new Error('Unsupported'); },
  });
  act(() => next.oncanplay());
  expect(result.current[0]).toMatchObject({ track: { title: 'next.wav' }, pitchFollowsSpeed: false });
  act(() => api.setPitch(-8));
  expect(next.playbackRate).toBe(0.92);
  act(() => api.setPitch(0));
  expect(next.playbackRate).toBe(1);
  unmount();
});

it('nudges both ways without changing the fader and respects file limits', () => {
  const { api, player, unmount } = deck();
  act(() => { api.setPitch(2.3); api.seek(10); api.nudge(0.02); });
  expect(player.currentTime).toBeCloseTo(10.02);
  act(() => api.nudge(-0.02));
  expect(player.currentTime).toBeCloseTo(10);
  expect(player.playbackRate).toBeCloseTo(1.023);
  act(() => api.nudge(-20));
  expect(player.currentTime).toBe(0);
  act(() => api.nudge(200));
  expect(player.currentTime).toBe(180);
  unmount();
});

it('protects live audio, returns to cue and releases object URLs', () => {
  const { api, player, result, unmount } = deck();
  act(() => { api.seek(12); api.cuePress(); api.play(); api.eject(); api.loadFile(new File([], 'x')); });
  expect(players.length).toBe(1);
  expect(api.canLoad()).toBe(false);
  act(() => { api.seek(16); api.cuePress(); });
  expect(player.currentTime).toBe(12);
  expect(result.current[0].status).toBe('paused');
  act(() => { api.cuePress(); api.seek(13); api.cueRelease(); });
  expect(player.currentTime).toBe(12);
  act(() => api.eject());
  expect(result.current[0].status).toBe('empty');
  expect(revoke).toHaveBeenCalledWith('blob:track-1');
  unmount();
});

it('ignores stale metadata and errors after replacing a paused track', () => {
  const { api, player, result, unmount } = deck();
  act(() => api.loadFile(new File([], 'next.wav')));
  expect(result.current[0].track?.title).toBe('a.wav');
  act(() => { players[1].oncanplay(); player.onerror(); player.onloadedmetadata(); });
  expect(result.current[0].track?.title).toBe('next.wav');
  unmount();
  expect(revoke).toHaveBeenCalledTimes(2);
});

it('commits a held cue with play and protects the running deck after release', () => {
  const { api, player, result, unmount } = deck();
  act(() => { api.cuePress(); api.seek(1); api.toggle(); api.cueRelease(); api.eject(); });
  expect(result.current[0].status).toBe('playing');
  expect(player.currentTime).toBe(1);
  expect(player.play).toHaveBeenCalledOnce();
  expect(player.pause).not.toHaveBeenCalled();
  expect(api.canLoad()).toBe(false);
  act(() => api.toggle());
  expect(result.current[0].status).toBe('paused');
  unmount();
});

it('retains cue, pitch and position when a replacement fails', () => {
  const { api, result, unmount } = deck();
  act(() => { api.seek(9); api.cuePress(); api.seek(12); api.setPitch(-3); });
  act(() => { api.loadFile(new File([], 'broken.wav')); players[1].onerror(); });
  expect(result.current[0]).toMatchObject({ track: { title: 'a.wav' }, cue: 9, time: 12, pitch: -3 });
  expect(revoke).toHaveBeenCalledWith('blob:track-2');
  act(() => { api.loadFile(new File([], 'bad.wav')); players[2].duration = Infinity; players[2].oncanplay(); });
  expect(result.current[0].track?.title).toBe('a.wav');
  unmount();
  expect(revoke).toHaveBeenCalledTimes(3);
});

it('expires a stalled file without changing cue, pitch or position and ignores late readiness', () => {
  vi.useFakeTimers();
  const { api, result, unmount } = deck();
  act(() => { api.seek(9); api.cuePress(); api.seek(12); api.setPitch(-3); });
  act(() => api.loadFile(new File([], 'stalled.wav')));
  const late = players[1].oncanplay;
  act(() => { vi.advanceTimersByTime(20_000); late(); });
  expect(result.current[0]).toMatchObject({
    track: { title: 'a.wav' }, cue: 9, time: 12, pitch: -3, error: 'File timed out. Original track kept.',
  });
  expect(revoke).toHaveBeenCalledWith('blob:track-2');
  expect(players[1].load).toHaveBeenCalledOnce();
  act(() => { api.loadFile(new File([], 'retry.wav')); players[2].oncanplay(); });
  expect(vi.getTimerCount()).toBe(0);
  expect(result.current[0]).toMatchObject({ track: { title: 'retry.wav' }, error: null });
  unmount();
});

it('setting a new local cue cancels a pending replacement', () => {
  vi.useFakeTimers();
  const { api, result, unmount } = deck();
  act(() => { api.seek(17); api.loadFile(new File([], 'pending.wav')); });
  const late = players[1].oncanplay;
  act(() => { api.cuePress(); late(); });
  expect(result.current[0]).toMatchObject({ track: { title: 'a.wav' }, cue: 17 });
  expect(vi.getTimerCount()).toBe(0);
  expect(revoke).toHaveBeenCalledWith('blob:track-2');
  unmount();
});

it('expires a stalled file over a paused library track', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { result, unmount } = renderHook(() => useHybridDeck({ resolveVideoId: async () => null }));
  const api = result.current[1];
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => { emitState(5); emitState(2); api.loadFile(new File([], 'pending.wav')); });
  act(() => { vi.advanceTimersByTime(20_000); });
  expect(result.current[0]).toMatchObject({
    track: libraryTrack, status: 'paused', error: 'File timed out. Original track kept.',
  });
  expect(revoke).toHaveBeenCalledOnce();
  unmount();
});

it('ignores late callbacks after another selection, play or eject', () => {
  const { api, result, unmount } = deck();
  act(() => api.loadFile(new File([], 'first.wav')));
  const stale = players[1].oncanplay;
  act(() => { api.loadFile(new File([], 'second.wav')); stale(); });
  const late = players[2].oncanplay;
  act(() => { api.play(); late(); });
  expect(result.current[0]).toMatchObject({ status: 'playing', track: { title: 'a.wav' } });
  act(() => { api.pause(); api.loadFile(new File([], 'third.wav')); api.eject(); });
  expect(result.current[0].status).toBe('empty');
  expect(revoke).toHaveBeenCalledTimes(4);
  unmount();
});

it('keeps a paused library selection through failed local replacements until canplay', async () => {
  const { result, unmount } = renderHook(() => useHybridDeck({ resolveVideoId: async () => null }));
  const api = result.current[1];
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => { emitState(5); emitState(2); });
  act(() => { api.loadFile(new File([], 'broken.wav')); players[0].onerror(); });
  expect(result.current[0]).toMatchObject({ status: 'paused', track: libraryTrack, error: 'Invalid audio. Original track kept.' });
  act(() => { api.loadFile(new File([], 'bad.wav')); players[1].duration = Infinity; players[1].oncanplay(); });
  expect(result.current[0].track?.id).toBe('library');
  expect(revoke).toHaveBeenCalledTimes(2);
  act(() => api.loadFile(new File([], 'good.wav')));
  expect(result.current[0].track?.id).toBe('library');
  act(() => players[2].oncanplay());
  expect(result.current[0].track?.title).toBe('good.wav');
  unmount();
});

it.each(['toggle', 'cuePress'] as const)('cancels a pending file on library %s', async command => {
  const { result, unmount } = renderHook(() => useHybridDeck({ resolveVideoId: async () => null }));
  const api = result.current[1];
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => { emitState(5); api.loadFile(new File([], 'late.wav')); });
  const stale = players[0].oncanplay;
  act(() => { api[command](); stale(); });
  expect(revoke).toHaveBeenCalledOnce();
  expect(result.current[0].track?.id).toBe('library');
  unmount();
});

it('keeps a cued file through a failed library lookup', async () => {
  const { result, api, unmount } = deck();
  act(() => { api.seek(8); api.cuePress(); api.setPitch(4); });
  await act(async () => api.load({ ...libraryTrack, youtubeId: '' }));
  expect(result.current[0]).toMatchObject({ track: { title: 'a.wav' }, time: 8, cue: 8, pitch: 4, switching: false });
  expect(revoke).not.toHaveBeenCalled();
  unmount();
});

it('keeps a newly set local cue through late stream confirmation and allows a fresh load', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { result, api, unmount } = deck();
  act(() => { api.mountRef(document.createElement('div')); api.seek(17); api.setPitch(-3); });
  await act(async () => api.load(libraryTrack));
  expect(result.current[0]).toMatchObject({ switching: true });
  act(() => { api.cuePress(); api.cueRelease(); });
  act(() => { emitState(5); vi.advanceTimersByTime(21_000); });
  expect(result.current[0]).toMatchObject({
    track: { title: 'a.wav' }, time: 17, cue: 17, pitch: -3, switching: false, error: null,
  });
  expect(revoke).not.toHaveBeenCalled();
  await act(async () => api.load(libraryTrack));
  act(() => emitState(5));
  expect(result.current[0].track?.id).toBe('library');
  expect(revoke).toHaveBeenCalledOnce();
  unmount();
});

it('re-pauses unsolicited stream starts during staging and after local playback wins', async () => {
  const { result, api, player, unmount } = deck();
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => emitState(1));
  expect(pauseVideo).toHaveBeenCalledOnce();
  expect(result.current[0]).toMatchObject({ switching: true, track: { title: 'a.wav' } });
  act(() => { api.play(); emitState(1); emitState(5); });
  expect(pauseVideo).toHaveBeenCalledTimes(2);
  expect(player.play).toHaveBeenCalledOnce();
  expect(result.current[0]).toMatchObject({ status: 'playing', track: { title: 'a.wav' } });
  expect(revoke).not.toHaveBeenCalled();
  unmount();
});

it('allows deliberate Play after a staged stream confirms its cue', async () => {
  const { result, api, unmount } = deck();
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => { emitState(1); emitState(5); });
  expect(result.current[0].track?.id).toBe('library');
  pauseVideo.mockClear();
  act(() => { api.play(); emitState(1); });
  expect(playVideo).toHaveBeenCalledOnce();
  expect(pauseVideo).not.toHaveBeenCalled();
  expect(api.canLoad()).toBe(false);
  unmount();
});

it('commits the library track only on a real cue event, not the ready fallback', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { result, api, unmount } = deck();
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  expect(cueVideo).toHaveBeenCalledWith('example');
  act(() => vi.advanceTimersByTime(4000));
  expect(result.current[0].track?.title).toBe('a.wav');
  expect(revoke).not.toHaveBeenCalled();
  act(() => emitState(5));
  expect(result.current[0].track?.id).toBe('library');
  expect(revoke).toHaveBeenCalledOnce();
  unmount();
});

it('retains the file until CUED identifies the latest library selection', async () => {
  const { result, api, unmount } = deck();
  act(() => { api.mountRef(document.createElement('div')); api.seek(7); api.cuePress(); });
  await act(async () => api.load(libraryTrack));
  await act(async () => api.load({ ...libraryTrack, id: 'next', youtubeId: 'nextId' }));
  expect(cueVideo).toHaveBeenLastCalledWith('nextId');
  for (const url of [videoUrl, '', 'invalid', 'https://www.youtube.com/watch?v=nextId2']) {
    videoUrl = url;
    act(() => emitState(5));
    expect(result.current[0]).toMatchObject({ track: { title: 'a.wav' }, cue: 7, switching: true });
    expect(revoke).not.toHaveBeenCalled();
  }
  videoUrl = 'https://www.youtube.com/watch?t=0&v=nextId';
  act(() => emitState(5));
  expect(result.current[0].track?.id).toBe('next');
  expect(revoke).toHaveBeenCalledOnce();
  unmount();
});

it.each(['play', 'split', 'timeout'])('cancels a pending stream on %s and ignores late cue', async action => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { result, api, unmount } = deck();
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  act(() => {
    if (action === 'play') api.play();
    if (action === 'split') api.route({ split: true, monitor: 0.2, eq: { High: 0, Mid: 0, Low: 0 } });
    if (action === 'timeout') vi.advanceTimersByTime(21000);
  });
  act(() => emitState(5));
  expect(result.current[0]).toMatchObject({ track: { title: 'a.wav' }, switching: false });
  expect(revoke).not.toHaveBeenCalled();
  unmount();
});

it('keeps playing and displays the accepted speed if the browser limits pitch', () => {
  const { api, player, result, unmount } = deck();
  let rate = 1;
  Object.defineProperty(player, 'playbackRate', {
    get: () => rate,
    set: (value: number) => {
      if (value < 1) throw new DOMException('Unsupported', 'NotSupportedError');
      rate = Math.min(value, 1.05);
    },
  });
  act(() => { api.play(); api.setPitch(8); });
  expect(result.current[0]).toMatchObject({ pitch: 5, error: expect.stringContaining('speed') });
  act(() => player.onratechange());
  expect(result.current[0]).toMatchObject({ pitch: 5, error: expect.stringContaining('speed') });
  act(() => api.setPitch(-8));
  expect(result.current[0]).toMatchObject({ pitch: 5, status: 'playing', error: expect.stringContaining('speed') });
  act(() => api.setPitch(0));
  expect(result.current[0]).toMatchObject({ pitch: 0, status: 'playing', error: null });
  unmount();
});

it('protects a native resume before play dispatch and cancels staged file replacement', () => {
  const { api, player, result, unmount } = deck();
  act(() => api.loadFile(new File([], 'pending.wav')));
  const finish = players[1].oncanplay;
  player.paused = false;
  expect(api.canLoad()).toBe(false);
  act(() => { api.eject(); api.loadFile(new File([], 'new.wav')); finish(); });
  expect(players).toHaveLength(2);
  expect(player.pause).not.toHaveBeenCalled();
  act(() => player.onplay());
  expect(result.current[0]).toMatchObject({ status: 'playing', track: { title: 'a.wav' } });
  unmount();
});

it('abandons a staged library cue when the browser resumes the file', async () => {
  const { api, player, result, unmount } = deck();
  act(() => api.mountRef(document.createElement('div')));
  await act(async () => api.load(libraryTrack));
  player.paused = false;
  act(() => player.onplay());
  act(() => emitState(5));
  expect(result.current[0]).toMatchObject({ status: 'playing', switching: false, track: { title: 'a.wav' } });
  expect(revoke).not.toHaveBeenCalled();
  unmount();
});

it('tracks native speed changes and ignores late events from an ejected file', () => {
  const { api, player, result, unmount } = deck();
  act(() => { api.play(); api.setPitch(-8); });
  player.playbackRate = 1.036;
  act(() => player.onratechange());
  expect(result.current[0]).toMatchObject({ pitch: 3.6, status: 'playing' });
  expect(player.pause).not.toHaveBeenCalled();
  act(() => { api.pause(); api.eject(); api.loadFile(new File([], 'next.wav')); });
  act(() => player.onratechange());
  expect(result.current[0]).toMatchObject({ pitch: 0, track: { title: 'next.wav' } });
  unmount();
});

it.each([
  { latch: false, expected: 12 },
  { latch: true, expected: 13 },
])('handles a rejected start with cue latch $latch before native pause', async ({ latch, expected }) => {
  const { api, player, result, unmount } = deck();
  let rejectStart!: (reason: Error) => void;
  player.play.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectStart = reject; }));
  act(() => { api.seek(12); api.cuePress(); api.cueRelease(); api.cuePress(); });
  player.currentTime = 13;
  if (latch) act(() => api.toggle());
  await act(async () => rejectStart(new DOMException('Blocked', 'NotAllowedError')));
  act(() => { player.onpause(); api.cueRelease(); });
  expect(player.pause).toHaveBeenCalled();
  expect(player.currentTime).toBe(expected);
  expect(result.current[0]).toMatchObject({
    status: 'paused', cue: 12, time: expected, error: 'Playback blocked. Press play to retry.',
  });
  act(() => api.play());
  expect(result.current[0]).toMatchObject({ status: 'playing', error: null });
  unmount();
});

it('returns a native pause to cue before a pending play rejection arrives', async () => {
  const { api, player, result, unmount } = deck();
  let rejectPlay!: (reason: Error) => void;
  player.play.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectPlay = reject; }));
  player.currentTime = 12;
  act(() => { api.cuePress(); api.cueRelease(); api.cuePress(); });
  player.currentTime = 13;
  act(() => player.onpause());
  expect(player.currentTime).toBe(12);
  await act(async () => rejectPlay(new DOMException('Interrupted', 'AbortError')));
  expect(result.current[0]).toMatchObject({ status: 'paused', time: 12, error: null });
  act(() => { api.seek(20); api.cueRelease(); });
  expect(player.currentTime).toBe(20);
  unmount();
});

it('ignores a queued pause after resume and preserves the position of a latched cue', () => {
  const { api, player, result, unmount } = deck();
  act(() => api.cuePress());
  player.currentTime = 3;
  player.paused = false;
  act(() => player.onpause());
  expect(result.current[0].status).toBe('playing');
  act(() => api.toggle());
  player.paused = true;
  act(() => { player.onpause(); api.cueRelease(); });
  expect(result.current[0]).toMatchObject({ status: 'paused', time: 3 });
  unmount();
});

it('returns a completed preview to cue and ignores a delayed end after replay', () => {
  const { api, player, result, unmount } = deck();
  player.currentTime = 12;
  act(() => { api.cuePress(); api.cueRelease(); api.cuePress(); });
  player.currentTime = player.duration;
  player.ended = true;
  act(() => { player.onended(); api.cueRelease(); });
  expect(player.currentTime).toBe(12);
  expect(result.current[0]).toMatchObject({ status: 'paused', time: 12, cue: 12 });
  player.ended = false;
  act(() => { api.cuePress(); player.onended(); });
  expect(api.canLoad()).toBe(false);
  act(() => api.cueRelease());
  unmount();
});

it('leaves a latched cue at the natural end of the file', () => {
  const { api, player, result, unmount } = deck();
  act(() => { api.cuePress(); api.toggle(); });
  player.currentTime = player.duration;
  player.ended = true;
  act(() => { player.onended(); api.cueRelease(); });
  expect(result.current[0]).toMatchObject({ status: 'ended', time: player.duration });
  unmount();
});

it('keeps a fallback file paused during split and requires fresh Play in stereo', () => {
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('No output'); } });
  const { api, player, result, unmount } = deck();
  const eq = { High: 0, Mid: 0, Low: 0 };
  act(() => {
    api.setVolume(60);
    api.route({ split: true, monitor: 1, eq });
    api.play();
    api.cuePress();
    api.cueRelease();
  });
  expect(player.play).not.toHaveBeenCalled();
  expect(player.volume).toBe(0);
  player.paused = false;
  act(() => player.onplay());
  expect(player.pause).toHaveBeenCalledOnce();
  expect(result.current[0].status).toBe('ready');
  act(() => api.route({ split: false, monitor: 0, eq }));
  expect(player.pause).toHaveBeenCalledTimes(2);
  expect(player.volume).toBe(0.6);
  expect(player.play).not.toHaveBeenCalled();
  act(() => api.play());
  expect(player.play).toHaveBeenCalledOnce();
  unmount();
});

it.each([-0.02, 0.02])('stores a single %s second nudge as a new local cue', delta => {
  const { api, player, result, unmount } = deck();
  act(() => { api.seek(10); api.cuePress(); api.cueRelease(); api.nudge(delta); api.cuePress(); api.cueRelease(); });
  expect(player.play).not.toHaveBeenCalled();
  expect(result.current[0].cue).toBeCloseTo(10 + delta, 5);
  player.currentTime += 0.002;
  act(() => api.cuePress());
  expect(player.play).toHaveBeenCalledOnce();
  player.currentTime = 14;
  act(() => api.cueRelease());
  expect(player.currentTime).toBeCloseTo(10 + delta, 5);
  unmount();
});
