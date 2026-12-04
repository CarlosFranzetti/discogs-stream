import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useBackgroundVerifier } from './useBackgroundVerifier';
import type { Track } from '@/types/track';

const mk = (id: string, extra: Partial<Track> = {}): Track => ({
  id,
  artist: 'Artist',
  title: `Title ${id}`,
  album: 'Album',
  year: 2021,
  genre: 'g',
  label: 'l',
  duration: 200,
  coverUrl: 'https://img/cover.jpg',
  youtubeId: '',
  source: 'collection',
  ...extra,
});

const MIN = 60_000;

describe('useBackgroundVerifier', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function setup(opts: {
    tracks: Track[];
    current?: Track | null;
    detailed?: ReturnType<typeof vi.fn>;
  }) {
    const patchTrack = vi.fn();
    const updateTrack = vi.fn();
    const searchForVideo = vi.fn(async () => '');
    const detailed = opts.detailed;
    const hook = renderHook(
      ({ tracks }: { tracks: Track[] }) =>
        useBackgroundVerifier({
          tracks,
          currentTrack: opts.current ?? null,
          isPlaying: false,
          searchForVideo,
          searchForVideoDetailed: detailed as never,
          updateTrack,
          patchTrack,
        }),
      { initialProps: { tracks: opts.tracks } },
    );
    return { ...hook, patchTrack, updateTrack, searchForVideo };
  }

  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('leaves the status alone on an error outcome and tries again later', async () => {
    const detailed = vi.fn(async () => ({ videoId: '', outcome: 'error' as const }));
    const { patchTrack, updateTrack } = setup({ tracks: [mk('a')], detailed });
    await advance(4000);
    expect(detailed).toHaveBeenCalledTimes(1);
    expect(patchTrack).not.toHaveBeenCalled();
    expect(updateTrack).not.toHaveBeenCalled();
    await advance(MIN);
    expect(detailed).toHaveBeenCalledTimes(2);
    expect(patchTrack).not.toHaveBeenCalled();
  });

  it('attempts a dead track at most 3 times, forcing only on retries', async () => {
    const detailed = vi.fn(async (_t: Track, _o?: { force?: boolean }) => ({ videoId: '', outcome: 'none' as const }));
    const { patchTrack, updateTrack } = setup({ tracks: [mk('dead')], detailed });
    await advance(4000);
    expect(detailed).toHaveBeenCalledTimes(1);
    expect(detailed.mock.calls[0][1]).toMatchObject({ force: false });
    expect(patchTrack).toHaveBeenCalledWith('dead', { workingStatus: 'non_working' });
    await advance(10 * MIN);
    await advance(60 * MIN);
    await advance(6 * 60 * MIN);
    expect(detailed).toHaveBeenCalledTimes(3);
    expect(detailed.mock.calls[1][1]).toMatchObject({ force: true });
    expect(detailed.mock.calls[2][1]).toMatchObject({ force: true });
    expect(updateTrack).not.toHaveBeenCalled(); // patch mode never uses the whole-track write
  });

  it('keeps its schedule when the tracks array changes identity', async () => {
    const detailed = vi.fn(async (_t: Track, _o?: { force?: boolean }) => ({ videoId: '', outcome: 'none' as const }));
    const tracks = [mk('dead')];
    const { rerender } = setup({ tracks, detailed });
    // Churn faster than the 3 s poll: the first look must still happen.
    for (let i = 0; i < 5; i++) {
      rerender({ tracks: [...tracks] });
      await advance(1000);
    }
    expect(detailed).toHaveBeenCalledTimes(1);
    // Churn through the backoff window: no extra attempts, no early retry.
    for (let i = 0; i < 50; i++) {
      rerender({ tracks: [...tracks] });
      await advance(1000);
    }
    expect(detailed).toHaveBeenCalledTimes(1);
    await advance(MIN);
    expect(detailed).toHaveBeenCalledTimes(2);
  });

  it('never writes non_working or an empty id over a track that has a video, and skips the playing one', async () => {
    const playing = mk('p', { youtubeId: 'vid', coverUrl: '/placeholder.svg' });
    const detailed = vi.fn(async (_t: Track, _o?: { force?: boolean }) => ({ videoId: '', outcome: 'none' as const }));
    const { patchTrack } = setup({ tracks: [playing], current: playing, detailed });
    await advance(10_000);
    expect(detailed).not.toHaveBeenCalled();
    expect(patchTrack).not.toHaveBeenCalled();
  });

  it('does not overwrite a video the player resolved while the search was running', async () => {
    let release!: (v: { videoId: string; outcome: 'found' }) => void;
    const detailed = vi.fn(() => new Promise<{ videoId: string; outcome: 'found' }>((r) => { release = r; }));
    const t = mk('a');
    const { rerender, patchTrack } = setup({ tracks: [t], detailed });
    await advance(3100);
    expect(detailed).toHaveBeenCalledTimes(1);
    rerender({ tracks: [{ ...t, youtubeId: 'playerId', workingStatus: 'working' }] });
    await act(async () => { release({ videoId: 'otherId', outcome: 'found' }); });
    await advance(100);
    const patches = patchTrack.mock.calls.map(c => c[1]);
    expect(patches.every(p => p.youtubeId === undefined)).toBe(true);
  });

  it('reports a found video as a patch of only the fields it determined', async () => {
    const detailed = vi.fn(async () => ({ videoId: 'abc', outcome: 'found' as const }));
    const { patchTrack, result } = setup({ tracks: [mk('a')], detailed });
    await advance(3100);
    expect(patchTrack).toHaveBeenCalledWith('a', { youtubeId: 'abc', workingStatus: 'working' });
    expect(typeof result.current.triggerImmediate).toBe('function');
  });

  it('falls back to a whole-track update merged onto the newest copy when no patchTrack is given', async () => {
    const updateTrack = vi.fn();
    const searchForVideo = vi.fn(async () => 'zzz');
    renderHook(() =>
      useBackgroundVerifier({ tracks: [mk('a')], currentTrack: null, isPlaying: false, searchForVideo, updateTrack }),
    );
    await advance(3100);
    expect(updateTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', youtubeId: 'zzz', workingStatus: 'working' }));
  });
});
