import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runDiscogsSync, type DiscogsSyncDeps } from './discogsSync';
import type { TrackCacheRow } from '@/hooks/useTrackCache';
import type { Track } from '@/types/track';

import { confirmedStamp } from '../../supabase/functions/discogs-api/stamp';

type Call = { action: string; params: Record<string, unknown> };

const row = (source: TrackCacheRow['source'], releaseId: number): TrackCacheRow => ({
  owner_key: 'me', source, track_id: `${source}-${releaseId}-1`, release_id: releaseId, track_position: '1',
  artist: 'A', title: 'T', album: 'B', genre: 'g', label: 'l', year: 2000, country: null,
  cover1: null, cover2: null, cover3: null, cover4: null, youtube1: null, youtube2: null,
  working_status: 'working', duration: null,
});

const mkTrack = (source: Track['source'], releaseId: number): Track => ({
  id: `${source}-${releaseId}-1`, title: 'T', artist: 'A', album: 'B', year: 2000, genre: 'g', label: 'l',
  duration: 240, coverUrl: '', youtubeId: '', source, discogsReleaseId: releaseId,
} as Track);

/** Fake discogs-api: remote lists are arrays of release ids; every call is recorded. */
function setup(opts: {
  collection: number[]; wantlist: number[]; existing: TrackCacheRow[];
  upsert?: (tracks: Track[]) => Promise<void>;
  /** A function build from before the source-scoped action existed. */
  olderFunction?: boolean;
  stamp?: Response;
  acknowledgement?: Record<string, unknown>;
}) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { action: string; params: Record<string, unknown> };
    calls.push({ action: body.action, params: body.params });
    if (body.action === 'stamp_sync' && opts.stamp) return opts.stamp;
    let payload: unknown = { ok: true };
    if (body.action === 'collection_full') payload = { releases: opts.collection.map((id) => ({ id })) };
    if (body.action === 'wantlist_full') payload = { wants: opts.wantlist.map((id) => ({ id })) };
    if (body.action === 'soft_delete_source_releases' && opts.olderFunction) {
      return new Response(JSON.stringify({ error: 'Invalid action' }), { status: 400 });
    }
    if (body.action === 'soft_delete_releases' || body.action === 'soft_delete_source_releases') {
      payload = opts.acknowledgement ?? { ok: true, softDeleted: (body.params.release_ids as number[]).length };
    }
    return new Response(JSON.stringify(payload), { status: 200 });
  }));
  const deps: DiscogsSyncDeps = {
    ownerKey: 'me', session: 's', username: 'me',
    releasesToTracks: (raw, source) => (raw as { id: number }[]).map((r) => mkTrack(source, r.id)),
    upsertTracks: opts.upsert ? (_k, t) => opts.upsert!(t) : async () => {},
    loadTracks: async () => opts.existing,
  };
  // Every list (`all`) or one list's rows only (`scoped`).
  const softDeletes = () => calls
    .filter((c) => c.action === 'soft_delete_releases' || c.action === 'soft_delete_source_releases')
    .map((c) => ({ kind: c.action === 'soft_delete_releases' ? 'all' : 'scoped', ...c.params }));
  return { deps, softDeletes, calls };
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('runDiscogsSync reconcile', () => {
  it('soft-deletes the old wantlist rows when a release moved from wantlist to collection', async () => {
    const { deps, softDeletes } = setup({
      collection: [5], wantlist: [], existing: [row('wantlist', 5)],
    });
    const res = await runDiscogsSync(deps);
    expect(res.ok).toBe(true);
    expect(res.failedSource).toBeUndefined();
    expect(softDeletes()).toEqual([{ kind: 'scoped', release_ids: [5], source: 'wantlist' }]);
    expect(res.softDeleted).toBe(1);
  });

  it('keeps usable tracks but skips the success stamp when scoped cleanup is unsupported', async () => {
    const { deps, softDeletes, calls } = setup({
      collection: [5], wantlist: [], existing: [row('wantlist', 5)], olderFunction: true,
    });
    const res = await runDiscogsSync(deps);
    expect(res.ok).toBe(true);
    expect(res.reconciliationPending).toBe(true);
    expect(calls.some(c => c.action === 'stamp_sync')).toBe(false);
    // Never falls back to the every-list action: that would also flag the
    // collection rows the release now lives in.
    expect(softDeletes().filter((d) => d.kind === 'all')).toEqual([]);
    expect(res.softDeleted).toBe(0);
  });

  it.each([{}, { ok: false, softDeleted: 1 }, { ok: true, softDeleted: 0 }])(
    'withholds the timestamp for incomplete HTTP 200 cleanup responses %j',
    async acknowledgement => {
      const { deps, calls } = setup({
        collection: [7], wantlist: [], existing: [row('collection', 5)], acknowledgement,
      });
      const result = await runDiscogsSync(deps);
      expect(result).toMatchObject({ ok: true, upserted: 1, softDeleted: 0, reconciliationPending: true });
      expect(calls.some(c => c.action === 'stamp_sync')).toBe(false);
    },
  );

  it('stamps a confirmed move once', async () => {
    const { deps, calls } = setup({ collection: [7], wantlist: [], existing: [row('wantlist', 7)] });
    const result = await runDiscogsSync(deps);
    expect(result.reconciliationPending).toBeUndefined();
    expect(calls.filter(c => c.action === 'stamp_sync')).toHaveLength(1);
  });

  it('handles the reverse move, collection to wantlist', async () => {
    const { deps, softDeletes } = setup({
      collection: [], wantlist: [7], existing: [row('collection', 7)],
    });
    await runDiscogsSync(deps);
    expect(softDeletes()).toEqual([{ kind: 'scoped', release_ids: [7], source: 'collection' }]);
  });

  it('removing a release from one source only touches that source', async () => {
    const { deps, softDeletes } = setup({
      collection: [1, 2], wantlist: [2, 3],
      existing: [row('collection', 1), row('collection', 2), row('wantlist', 2), row('wantlist', 3), row('collection', 9)],
    });
    await runDiscogsSync(deps);
    // 9 is in neither list any more: every row for it goes, with no source.
    expect(softDeletes()).toEqual([{ kind: 'all', release_ids: [9] }]);
  });

  it('a release dropped from one list but kept in the other only loses that list\u2019s rows', async () => {
    const { deps, softDeletes } = setup({
      collection: [1], wantlist: [1, 2], existing: [row('collection', 1), row('collection', 2), row('wantlist', 2)],
    });
    await runDiscogsSync(deps);
    expect(softDeletes()).toEqual([{ kind: 'scoped', release_ids: [2], source: 'collection' }]);
  });

  it('keeps a release that is in both lists in both', async () => {
    const { deps, softDeletes } = setup({
      collection: [4], wantlist: [4], existing: [row('collection', 4), row('wantlist', 4)],
    });
    await runDiscogsSync(deps);
    expect(softDeletes()).toEqual([]);
  });

  it('ignores "similar" rows and never reconciles when a list failed to fetch', async () => {
    const { deps, softDeletes } = setup({
      collection: [1], wantlist: [], existing: [row('similar', 50), row('wantlist', 6)],
    });
    // wantlist fetch fails
    const base = globalThis.fetch as unknown as (u: string, i: RequestInit) => Promise<Response>;
    vi.stubGlobal('fetch', vi.fn(async (u: string, i: RequestInit) => {
      if (JSON.parse(String(i.body)).action === 'wantlist_full') return new Response('{}', { status: 500 });
      return base(u, i);
    }));
    const res = await runDiscogsSync(deps);
    expect(res.ok).toBe(true);
    expect(res.failedSource).toBe('wantlist');
    expect(softDeletes()).toEqual([]);
  });
});

describe('runDiscogsSync upserts', () => {
  it('keeps the old source and last successful sync time if the destination write fails', async () => {
    const { deps, softDeletes, calls } = setup({
      collection: [4], wantlist: [], existing: [row('wantlist', 4)],
      upsert: async () => { throw new Error('write failed'); },
    });
    expect((await runDiscogsSync(deps)).failedRows).toBe(1);
    expect(softDeletes()).toEqual([]);
    expect(calls.some(c => c.action === 'stamp_sync')).toBe(false);
  });

  it('treats a missing list as incomplete, even on HTTP 200', async () => {
    const { deps, softDeletes, calls } = setup({
      collection: [], wantlist: [], existing: [row('collection', 5)],
    });
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (JSON.parse(String(init.body)).action === 'collection_full') return new Response('{}');
      return original(url, init);
    }));
    expect((await runDiscogsSync(deps)).failedSource).toBe('collection');
    expect(softDeletes()).toEqual([]);
    expect(calls.some(c => c.action === 'stamp_sync')).toBe(false);
  });

  it('reports a failing chunk in failedRows and keeps going', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => i + 1); // 2 chunks of 100 + 50
    let n = 0;
    const { deps } = setup({
      collection: ids, wantlist: [], existing: [],
      upsert: async () => { if (++n === 1) throw new Error('chunk lost'); },
    });
    const res = await runDiscogsSync(deps);
    expect(res.ok).toBe(true);
    expect(res.failedRows).toBe(100);
    expect(res.upserted).toBe(50);
  });
});

it('requires a matching instant and a successful database response', () => {
  const expected = '2026-12-24T12:00:00.123Z';
  expect(confirmedStamp(expected, '2026-12-24T12:00:00.123+00:00', null)).toBe(true);
  expect(confirmedStamp(expected, expected, { message: 'private detail' })).toBe(false);
  expect(confirmedStamp(expected, undefined, null)).toBe(false);
  expect(confirmedStamp(expected, '2026-12-24T12:00:00.122Z', null)).toBe(false);
});

it.each([
  [500, '{"error":"private detail"}'],
  [200, '{"ok":"true"}'],
  [200, 'null'],
  [200, 'invalid'],
] as const)('retains writes after an unconfirmed stamp (%i, %s)', async (status, body) => {
  const upsert = vi.fn(async () => {});
  const { deps, calls } = setup({
    collection: [1], wantlist: [], existing: [], upsert, stamp: new Response(body, { status }),
  });
  const result = await runDiscogsSync(deps);
  expect(result).toMatchObject({ ok: true, upserted: 1, timestampPending: true });
  expect(result.error).toBeUndefined();
  expect(upsert).toHaveBeenCalledOnce();
  expect(calls.filter(c => c.action === 'stamp_sync')).toHaveLength(1);
});
