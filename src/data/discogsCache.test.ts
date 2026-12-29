import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_TRACKS, demoIfEmpty, replaceLibrarySource } from './demoCrate';
import { clearDiscogsCache, readDiscogsCache, writeDiscogsCache } from './discogsCache';

const owner = 'fixture-owner';
const key = 'discogs-stream:discogs-tracks:' + owner;
const collection = { ...DEMO_TRACKS[0], id: 'csv-1' };
const wanted = { ...collection, id: 'want-1', source: 'wantlist' as const };

describe('session-only demo crate', () => {
  afterEach(() => clearDiscogsCache(owner));

  it('uses the demo only for an empty library and preserves queued CSV restoration', () => {
    const restored = [collection];
    expect(demoIfEmpty([])).toBe(DEMO_TRACKS);
    expect(demoIfEmpty(restored)).toBe(restored);
  });

  it('drops the demo on wantlist reload and preserves other real rows in order', () => {
    const second = { ...collection, id: 'csv-2' };
    const previous = [collection, ...DEMO_TRACKS, wanted, second];
    const fresh = { ...wanted, title: 'Updated' };
    expect(replaceLibrarySource(previous, 'wantlist', [fresh])).toEqual([collection, second, fresh]);
    expect(replaceLibrarySource([wanted, ...DEMO_TRACKS], 'collection', [collection])).toEqual([wanted, collection]);
  });

  it('ignores empty, demo-only or wrong-source refreshes', () => {
    const previous = [collection];
    for (const rows of [[], DEMO_TRACKS, [wanted]]) {
      expect(replaceLibrarySource(previous, 'collection', rows)).toBe(previous);
    }
  });

  it('stores only library tracks and ignores a subsequent demo-only write', () => {
    writeDiscogsCache(owner, [...DEMO_TRACKS, wanted]);
    const raw = localStorage.getItem(key)!;
    expect(JSON.parse(raw).discogsTracks).toEqual([wanted]);
    writeDiscogsCache(owner, DEMO_TRACKS);
    expect(localStorage.getItem(key)).toBe(raw);
    expect(readDiscogsCache('other-fixture')).toBeNull();
  });

  it('filters both legacy arrays without modifying the stored snapshot', () => {
    const updatedAt = Date.now() - 1000;
    const raw = JSON.stringify({ updatedAt, discogsTracks: [DEMO_TRACKS[0], wanted], playableTracks: DEMO_TRACKS });
    localStorage.setItem(key, raw);
    expect(readDiscogsCache(owner)).toEqual({ updatedAt, discogsTracks: [wanted], playableTracks: [] });
    expect(localStorage.getItem(key)).toBe(raw);
  });

  it('treats a legacy all-demo library as a cache miss', () => {
    localStorage.setItem(key, JSON.stringify({ updatedAt: Date.now(), discogsTracks: DEMO_TRACKS, playableTracks: [] }));
    expect(readDiscogsCache(owner)).toBeNull();
  });
});
