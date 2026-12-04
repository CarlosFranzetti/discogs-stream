import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { supabase } from '@/integrations/supabase/client';
import { useTrackCache, trackCacheSignature, rowCacheSignature, trackToCacheFields, type TrackCacheRow } from './useTrackCache';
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

describe('useTrackCache.applyCachedMetadata', () => {
  const row = (id: string, extra: Record<string, unknown> = {}) => ({
    track_id: id, youtube1: null, youtube2: null, cover1: null, cover2: null, cover3: null, cover4: null,
    country: null, working_status: null, duration: null, ...extra,
  }) as unknown as Parameters<ReturnType<typeof useTrackCache>['applyCachedMetadata']>[1][number];

  const apply = () => renderHook(() => useTrackCache()).result.current.applyCachedMetadata;

  it('returns the same array and the same objects when nothing changes', () => {
    const tracks = [track('a'), track('b')];
    expect(apply()(tracks, [row('zzz')])).toBe(tracks);
    // a row that carries nothing new for a track that already has it all
    const full = { ...track('c'), youtubeId: 'y1', youtubeCandidates: ['y1'], coverUrl: 'http://c', coverUrls: ['http://c'], workingStatus: 'working' } as Track;
    const list = [full];
    expect(apply()(list, [row('c', { youtube1: 'y1', cover1: 'http://c' })])).toBe(list);
  });

  it('keeps unchanged track objects when only one track changes', () => {
    const a = track('a');
    const b = track('b');
    const out = apply()([a, b], [row('b', { youtube1: 'yt', working_status: 'working' })]);
    expect(out).not.toEqual([a, b]);
    expect(out[0]).toBe(a);
    expect(out[1]).not.toBe(b);
    expect(out[1].youtubeId).toBe('yt');
  });

  it('does not let the cached snapshot override newer in-memory candidates or covers', () => {
    const live = { ...track('a'), youtubeId: 'new1', youtubeCandidates: ['new1', 'new2'], coverUrl: 'http://new', coverUrls: ['http://new'] } as Track;
    const out = apply()([live], [row('a', { youtube1: 'old1', youtube2: 'old2', cover1: 'http://old' })]);
    expect(out[0].youtubeCandidates).toEqual(['new1', 'new2']);
    expect(out[0].coverUrls).toEqual(['http://new']);
    expect(out[0].youtubeId).toBe('new1');
  });

  it('fills what the track lacks from the row', () => {
    const out = apply()([track('a')], [row('a', { youtube1: 'y', youtube2: 'z', cover1: 'http://c', country: 'DE' })]);
    expect(out[0].youtubeCandidates).toEqual(['y', 'z']);
    expect(out[0].coverUrls).toEqual(['http://c']);
    expect(out[0].country).toBe('DE');
  });
});

describe('cache signatures', () => {
  // What the track-cache edge function stores for an upserted item.
  const serverRow = (t: Track): TrackCacheRow => {
    const item = { owner_key: 'o', ...trackToCacheFields(t) } as Record<string, unknown> & ReturnType<typeof trackToCacheFields>;
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null);
    const clip = (v: string | null | undefined) => (v === undefined || v === null ? null : v.slice(0, 500));
    const bounded = (v: string | null | undefined) => (v === undefined || v === null || v.length > 1000 ? null : v);
    return {
      owner_key: 'o', source: item.source, track_id: String(item.track_id).trim(),
      release_id: n(item.release_id), track_position: item.track_position ?? null,
      artist: String(item.artist || '').trim().slice(0, 500), title: String(item.title || '').trim().slice(0, 500),
      album: clip(item.album), genre: clip(item.genre), label: clip(item.label), year: n(item.year),
      country: item.country ?? null,
      cover1: bounded(item.cover1), cover2: bounded(item.cover2), cover3: bounded(item.cover3), cover4: bounded(item.cover4),
      youtube1: item.youtube1 ?? null, youtube2: item.youtube2 ?? null,
      working_status: item.working_status || 'pending',
      duration: n(item.duration) !== null && (n(item.duration) as number) > 0 ? n(item.duration) : null,
    };
  };

  const full: Track = {
    ...track('full'), artist: '  Artist  ', title: 'T'.repeat(700), album: 'Alb', genre: 'Techno', label: 'Tresor',
    year: 1995, country: 'DE', discogsReleaseId: 42, discogsTrackPosition: 'A1', duration: 200,
    coverUrl: 'http://c/1', coverUrls: ['http://c/1', 'http://c/2'], youtubeId: 'y1', youtubeCandidates: ['y1', 'y2'],
    workingStatus: 'working',
  } as Track;
  const cases: Record<string, Track> = {
    full,
    minimal: { ...track('min'), year: 0, album: '', genre: '', label: '' } as Track,
    placeholderCover: { ...track('ph'), coverUrl: '/placeholder.svg' } as Track,
    noYoutube: { ...full, id: 'noyt', youtubeId: '', youtubeCandidates: [] } as Track,
    durationZero: { ...full, id: 'd0', duration: 0 } as Track,
    duration240: { ...full, id: 'd240', duration: 240 } as Track,
    noCountry: { ...full, id: 'nc', country: undefined } as Track,
    longCover: { ...full, id: 'lc', coverUrl: 'http://x/' + 'a'.repeat(1100), coverUrls: [] } as Track,
  };

  for (const [name, t] of Object.entries(cases)) {
    it(`row the server stores equals the track signature: ${name}`, () => {
      expect(rowCacheSignature(serverRow(t))).toBe(trackCacheSignature(t));
    });
  }

  it('changing any one persisted field changes the signature', () => {
    const base = trackCacheSignature(full);
    const variants: Partial<Track>[] = [
      { id: 'other' }, { source: 'wantlist' }, { discogsReleaseId: 43 }, { discogsTrackPosition: 'B1' },
      { artist: 'X' }, { title: 'X' }, { album: 'X' }, { genre: 'X' }, { label: 'X' }, { year: 1996 },
      { country: 'US' }, { coverUrl: 'http://c/9', coverUrls: ['http://c/9', 'http://c/2'] },
      { coverUrls: ['http://c/1', 'http://c/3'] }, { youtubeId: 'z1', youtubeCandidates: ['z1', 'y2'] },
      { youtubeCandidates: ['y1', 'z2'] }, { workingStatus: 'non_working' }, { duration: 201 },
    ];
    for (const v of variants) expect(trackCacheSignature({ ...full, ...v } as Track)).not.toBe(base);
  });

  it('ignores fields that are not persisted', () => {
    expect(trackCacheSignature({ ...full, youtubeCandidates: ['y1', 'y2'], isLiked: true } as Track)).toBe(trackCacheSignature(full));
  });
});
