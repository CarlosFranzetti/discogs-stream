import { renderHook, act } from '@testing-library/react';
import { useYouTubeSearch } from './useYouTubeSearch';
import { supabase } from '@/integrations/supabase/client';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { Track } from '@/types/track';

describe('useYouTubeSearch', () => {
  const mockTrack: Track = {
    id: '1',
    artist: 'Artist',
    title: 'Title',
    album: 'Album',
    year: 2021,
    genre: 'Rock',
    label: 'Label',
    duration: 180,
    coverUrl: '',
    youtubeId: '',
    source: 'collection',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    const { result } = renderHook(() => useYouTubeSearch());
    act(() => {
      result.current.clearCache();
    });
  });

  it('should search for a video if not in cache', async () => {
    const mockResponse = { data: { videos: [{ videoId: 'mock-id', title: 'Mock Title', channelTitle: 'Mock Channel', thumbnail: 'mock-thumb' }] }, error: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(supabase.functions.invoke).mockResolvedValue(mockResponse as any);

    const { result } = renderHook(() => useYouTubeSearch());

    let videoId;
    await act(async () => {
      videoId = await result.current.searchForVideo(mockTrack);
    });

    expect(videoId).toBe('mock-id');
    expect(supabase.functions.invoke).toHaveBeenCalledWith('youtube-search', expect.objectContaining({
      body: expect.objectContaining({
        artist: 'Artist',
        title: 'Title',
      }),
    }));
  });

  it('should return empty string if search fails', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: null, error: { message: 'Error' } } as any);

    const { result } = renderHook(() => useYouTubeSearch());

    let videoId;
    await act(async () => {
      videoId = await result.current.searchForVideo(mockTrack);
    });

    expect(videoId).toBe('');
  });

  it('should throttle requests', async () => {
    const mockResponse = { data: { videos: [{ videoId: 'mock-id' }] }, error: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(supabase.functions.invoke).mockResolvedValue(mockResponse as any);

    const { result } = renderHook(() => useYouTubeSearch());

    const startTime = Date.now();
    await act(async () => {
      await Promise.all([
        result.current.searchForVideo({ ...mockTrack, id: '1', title: 'Title 1' }),
        result.current.searchForVideo({ ...mockTrack, id: '2', title: 'Title 2' }),
      ]);
    });
    const endTime = Date.now();

    // Since we have a 500ms throttle, the second request should have been delayed
    expect(endTime - startTime).toBeGreaterThanOrEqual(500);
  });

  describe('searchForVideoDetailed', () => {
    const invoke = () => vi.mocked(supabase.functions.invoke);

    it('reports found, none and error distinctly', async () => {
      const { result } = renderHook(() => useYouTubeSearch());

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      invoke().mockResolvedValueOnce({ data: { videos: [{ videoId: 'v1' }] }, error: null } as any);
      let r: unknown;
      await act(async () => { r = await result.current.searchForVideoDetailed({ ...mockTrack, id: 'a', title: 'A' }); });
      expect(r).toEqual({ videoId: 'v1', outcome: 'found' });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      invoke().mockResolvedValueOnce({ data: { videos: [] }, error: null } as any);
      await act(async () => { r = await result.current.searchForVideoDetailed({ ...mockTrack, id: 'b', title: 'B' }); });
      expect(r).toEqual({ videoId: '', outcome: 'none' });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      invoke().mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as any);
      await act(async () => { r = await result.current.searchForVideoDetailed({ ...mockTrack, id: 'c', title: 'C' }); });
      expect(r).toEqual({ videoId: '', outcome: 'error' });

      invoke().mockRejectedValueOnce(new Error('network'));
      await act(async () => { r = await result.current.searchForVideoDetailed({ ...mockTrack, id: 'd', title: 'D' }); });
      expect(r).toEqual({ videoId: '', outcome: 'error' });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      invoke().mockResolvedValueOnce({ data: { error: 'quota_exceeded' }, error: null } as any);
      await act(async () => { r = await result.current.searchForVideoDetailed({ ...mockTrack, id: 'e', title: 'E' }); });
      expect(r).toEqual({ videoId: '', outcome: 'error' });
      expect(result.current.isQuotaExceeded).toBe(true);
    });

    it('shares one request between concurrent callers for the same track', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      invoke().mockResolvedValue({ data: { videos: [{ videoId: 'shared' }] }, error: null } as any);
      const { result } = renderHook(() => useYouTubeSearch());
      const t = { ...mockTrack, id: 'x', title: 'Shared' };
      let out: string[] = [];
      await act(async () => {
        // Back-to-back calls, including one through searchForVideo and a throttled one.
        out = await Promise.all([
          result.current.searchForVideo(t),
          result.current.searchForVideo(t),
          result.current.searchForVideoDetailed(t).then(r => r.videoId),
        ]);
      });
      expect(out).toEqual(['shared', 'shared', 'shared']);
      expect(invoke()).toHaveBeenCalledTimes(1);
    });

    it('isSearching stays true until every running search has finished', async () => {
      const releases: Array<() => void> = [];
      invoke().mockImplementation(() => new Promise((resolve) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        releases.push(() => resolve({ data: { videos: [{ videoId: 'v' }] }, error: null } as any));
      }));
      const { result } = renderHook(() => useYouTubeSearch());
      let p1: Promise<unknown>, p2: Promise<unknown>;
      await act(async () => {
        p1 = result.current.searchForVideo({ ...mockTrack, id: '1', title: 'One' });
        p2 = result.current.searchForVideo({ ...mockTrack, id: '2', title: 'Two' });
      });
      expect(result.current.isSearching).toBe(true);
      await vi.waitFor(() => expect(releases.length).toBe(1));
      await act(async () => { releases[0](); await p1; });
      expect(result.current.isSearching).toBe(true); // second still running
      await vi.waitFor(() => expect(releases.length).toBe(2));
      await act(async () => { releases[1](); await p2; });
      expect(result.current.isSearching).toBe(false);
    });
  });
});
