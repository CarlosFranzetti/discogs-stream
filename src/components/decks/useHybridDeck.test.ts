import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { crossfadeGains, deckVolume } from '@/lib/mixer';
import { useHybridDeck } from './useHybridDeck';

const players: FakeAudio[] = [];
class FakeAudio {
  constructor() { players.push(this); }
  currentTime = 0;
  duration = 180;
  volume = 1;
  playbackRate = 1;
  preservesPitch = true;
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
  players.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:track-' + players.length;
    static revokeObjectURL = revoke;
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

function deck(name = 'a.wav') {
  const hook = renderHook(() => useHybridDeck({ resolveVideoId: async () => null }));
  const api = hook.result.current[1];
  act(() => api.loadFile(new File([], name)));
  const player = players[players.length - 1];
  act(() => player.onloadedmetadata());
  return { ...hook, api, player };
}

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
