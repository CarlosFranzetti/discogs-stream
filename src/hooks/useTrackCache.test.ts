import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { supabase } from '@/integrations/supabase/client';
import { useTrackCache } from './useTrackCache';
import type { Track } from '@/types/track';

const invoke = supabase.functions.invoke as unknown as ReturnType<typeof vi.fn>;

function track(id: string): Track {
  return {
    id, title: id, artist: 'A', album: 'B', year: 2000, genre: 'g', label: 'l', duration: 240,
    coverUrl: '', coverUrls: [], youtubeId: '', youtubeCandidates: [], source: 'collection',
  } as Track;
}

describe('useTrackCache.upsertTracks', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    invoke.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('de-duplicates by track_id', async () => {
    invoke.mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useTrackCache());
    await result.current.upsertTracks('csv-x', [track('a'), track('a'), track('b')]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body.items).toHaveLength(2);
  });

  it('retries a failed chunk once after 1.5s and succeeds', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('boom') }).mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useTrackCache());
    const p = result.current.upsertTracks('csv-x', [track('a')]);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(p).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('continues after a failing chunk, then throws with row counts', async () => {
    const many = Array.from({ length: 600 }, (_, i) => track(`t${i}`));
    invoke
      .mockResolvedValueOnce({ data: { error: 'bad' }, error: null }) // chunk 1
      .mockResolvedValueOnce({ data: null, error: new Error('still bad') }) // chunk 1 retry
      .mockResolvedValue({ data: {}, error: null }); // chunk 2
    const { result } = renderHook(() => useTrackCache());
    const p = result.current.upsertTracks('csv-x', many).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1500);
    const err = (await p) as Error;
    expect(err.message).toBe('track-cache upsert failed for 500 of 600 rows');
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
