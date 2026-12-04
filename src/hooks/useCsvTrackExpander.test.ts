import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Track } from '@/types/track';

const discogsPublic = vi.fn();
vi.mock('@/lib/discogsPublic', () => ({ discogsPublic: (...a: unknown[]) => discogsPublic(...a) }));

import { useCsvTrackExpander } from './useCsvTrackExpander';

const placeholder = { id: 'csv-collection-9', title: 'Album', artist: 'Art', album: 'Album', year: 2000, genre: 'g', label: 'l',
  duration: 240, coverUrl: '', youtubeId: '', source: 'collection', discogsReleaseId: 9 } as Track;

const expand = async (tracklist: { position?: string; title: string }[]) => {
  discogsPublic.mockResolvedValue({ id: 9, title: 'Album', tracklist });
  const { result } = renderHook(() => useCsvTrackExpander());
  return (await result.current.expandRelease(placeholder)).map((t) => t.id);
};

describe('useCsvTrackExpander ids', () => {
  beforeEach(() => discogsPublic.mockReset());

  it('keeps ids of non-colliding tracks unchanged', async () => {
    expect(await expand([{ position: 'A1', title: 'a' }, { position: 'B1', title: 'b' }, { title: 'c' }]))
      .toEqual(['collection-9-A1', 'collection-9-B1', 'collection-9-3']);
  });

  it('makes a blank-position fallback unique when it would equal a real position', async () => {
    // blank at index 1 falls back to "2", which the third track really has
    const ids = await expand([{ position: '1', title: 'a' }, { title: 'b' }, { position: '2', title: 'c' }]);
    expect(ids).toEqual(['collection-9-1', 'collection-9-2-2', 'collection-9-2']);
    expect(new Set(ids).size).toBe(3);
  });

  it('makes a repeated real position unique, first one unchanged', async () => {
    const ids = await expand([{ position: 'A1', title: 'a' }, { position: 'A1', title: 'b' }]);
    expect(ids).toEqual(['collection-9-A1', 'collection-9-A1-2']);
  });
});
