import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  discogsPublic,
  discogsPublicStatus,
  DiscogsPublicError,
  __configureDiscogsPublic,
  __resetDiscogsPublic,
} from './discogsPublic';

type Body = { release_id?: number; path?: string };

function res(status: number, headers: Record<string, string> = {}, body: unknown = { ok: true }) {
  return new Response(JSON.stringify(body), { status, headers });
}

/** Installs a fake fetch; `handler` gets the parsed request body and the 1-based call number. */
function install(handler: (body: Body, n: number) => Response) {
  const calls: Body[] = [];
  const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Body;
    calls.push(body);
    return handler(body, calls.length);
  });
  __configureDiscogsPublic({ fetch: fetchMock as unknown as typeof fetch });
  return { calls, fetchMock };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const HIT = { 'x-cache': 'hit' };
const MISS = { 'x-cache': 'miss' };

beforeEach(() => {
  vi.useFakeTimers();
  __resetDiscogsPublic();
});

afterEach(() => {
  __resetDiscogsPublic();
  vi.useRealTimers();
});

describe('discogsPublic queue', () => {
  it('posts the request body as JSON and resolves with the parsed body', async () => {
    const { fetchMock } = install(() => res(200, HIT, { id: 7 }));
    const p = discogsPublic<{ id: number }>({ release_id: 7 });
    await flush();
    await expect(p).resolves.toEqual({ id: 7 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/functions/v1/discogs-public');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ release_id: 7 });
  });

  it('runs high before normal before low', async () => {
    const { calls } = install(() => res(200, HIT));
    const a = discogsPublic({ release_id: 1 }); // starts immediately
    const l = discogsPublic({ release_id: 2 }, 'low');
    const n = discogsPublic({ release_id: 3 }, 'normal');
    const h = discogsPublic({ release_id: 4 }, 'high');
    await flush();
    await Promise.all([a, l, n, h]);
    expect(calls.map((c) => c.release_id)).toEqual([1, 4, 3, 2]);
  });

  it('is FIFO within a priority and defaults to normal', async () => {
    const { calls } = install(() => res(200, HIT));
    const ps = [10, 11, 12, 13].map((id) => discogsPublic({ release_id: id }));
    await flush();
    await Promise.all(ps);
    expect(calls.map((c) => c.release_id)).toEqual([10, 11, 12, 13]);
  });

  it('de-duplicates identical requests and upgrades the queued priority', async () => {
    const { calls } = install(() => res(200, HIT));
    const first = discogsPublic({ release_id: 1 });
    const x1 = discogsPublic({ path: '/marketplace/stats/9' }, 'low');
    const y = discogsPublic({ release_id: 3 }, 'normal');
    const x2 = discogsPublic({ path: '/marketplace/stats/9' }, 'high');
    expect(x2).toBe(x1);
    // in-flight dedupe too
    expect(discogsPublic({ release_id: 1 })).toBe(first);
    await flush();
    await Promise.all([first, x1, y]);
    expect(calls.map((c) => c.release_id ?? c.path)).toEqual([1, '/marketplace/stats/9', 3]);
  });

  it('waits minGapMs after a miss (and after a response with no header)', async () => {
    const { fetchMock } = install(() => res(200, MISS));
    discogsPublic({ release_id: 1 });
    discogsPublic({ release_id: 2 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1099);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not wait after a cache hit', async () => {
    const { fetchMock } = install(() => res(200, HIT));
    discogsPublic({ release_id: 1 });
    discogsPublic({ release_id: 2 });
    discogsPublic({ release_id: 3 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('pauses everything for Retry-After on 429, then retries at the front', async () => {
    const { calls, fetchMock } = install((_b, n) => (n === 1 ? res(429, { 'Retry-After': '10' }) : res(200, HIT)));
    const a = discogsPublic({ release_id: 1 });
    const b = discogsPublic({ release_id: 2 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(discogsPublicStatus().pausedUntil).toBe(Date.now() + 10_000);
    expect(discogsPublicStatus().queued).toBe(2);
    await vi.advanceTimersByTimeAsync(9999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([a, b]);
    expect(calls.map((c) => c.release_id)).toEqual([1, 1, 2]);
  });

  it('clamps Retry-After to 5..120 seconds and defaults to 30', async () => {
    install((_b, n) => (n === 1 ? res(429) : res(200, HIT)));
    discogsPublic({ release_id: 1 });
    await flush();
    expect(discogsPublicStatus().pausedUntil - Date.now()).toBe(30_000);

    __resetDiscogsPublic();
    install((_b, n) => (n === 1 ? res(429, { 'Retry-After': '1' }) : res(200, HIT)));
    discogsPublic({ release_id: 1 });
    await flush();
    expect(discogsPublicStatus().pausedUntil - Date.now()).toBe(5_000);

    __resetDiscogsPublic();
    install((_b, n) => (n === 1 ? res(429, { 'Retry-After': '9999' }) : res(200, HIT)));
    discogsPublic({ release_id: 1 });
    await flush();
    expect(discogsPublicStatus().pausedUntil - Date.now()).toBe(120_000);
  });

  it('backs off 5s then 10s on 502; the third failure rejects and the queue continues', async () => {
    const { calls, fetchMock } = install((b) => (b.release_id === 1 ? res(502) : res(200, HIT)));
    const failing = discogsPublic({ release_id: 1 }).catch((e: unknown) => e);
    const other = discogsPublic({ release_id: 2 });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // second attempt at t=5s
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1); // third attempt at t=15s
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const err = await failing;
    expect(err).toBeInstanceOf(DiscogsPublicError);
    expect((err as DiscogsPublicError).status).toBe(502);
    // the queue continues after the (20s) backoff
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(other).resolves.toEqual({ ok: true });
    expect(calls.map((c) => c.release_id)).toEqual([1, 1, 1, 2]);
  });

  it('treats network errors as retryable with status 0 on exhaustion', async () => {
    const fetchMock = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    __configureDiscogsPublic({ fetch: fetchMock as unknown as typeof fetch });
    const p = discogsPublic({ release_id: 1 }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5000 + 10_000);
    const err = (await p) as DiscogsPublicError;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(err.status).toBe(0);
  });

  it('rejects 404 at once without pausing or retrying', async () => {
    const { fetchMock } = install(() => res(404));
    const p = discogsPublic({ release_id: 1 }).catch((e: unknown) => e);
    await flush();
    const err = (await p) as DiscogsPublicError;
    expect(err).toBeInstanceOf(DiscogsPublicError);
    expect(err.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(discogsPublicStatus().pausedUntil).toBe(0);
  });

  it('drops low-priority entries waiting more than 60s while paused', async () => {
    const { fetchMock } = install((_b, n) => (n === 1 ? res(429, { 'Retry-After': '120' }) : res(200, HIT)));
    const keep = discogsPublic({ release_id: 1 }, 'normal');
    const stale = discogsPublic({ release_id: 2 }, 'low').catch((e: unknown) => e);
    await flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(discogsPublicStatus().queued).toBe(2); // not yet stale
    await vi.advanceTimersByTimeAsync(2000);
    const err = (await stale) as DiscogsPublicError;
    expect(err.status).toBe(0);
    expect(err.message).toBe('dropped: queue congested');
    expect(discogsPublicStatus().queued).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(keep).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls.length).toBe(2);
  });

  it('reports queued, inFlight and pausedUntil', async () => {
    install(() => res(200, HIT));
    expect(discogsPublicStatus()).toEqual({ queued: 0, inFlight: 0, pausedUntil: 0 });
    const a = discogsPublic({ release_id: 1 });
    const b = discogsPublic({ release_id: 2 });
    expect(discogsPublicStatus()).toEqual({ queued: 1, inFlight: 1, pausedUntil: 0 });
    await flush();
    await Promise.all([a, b]);
    expect(discogsPublicStatus()).toEqual({ queued: 0, inFlight: 0, pausedUntil: 0 });
  });

  it('never pauses longer than the cap when several entries fail in a row', async () => {
    install(() => res(502));
    const ps = [1, 2, 3, 4].map((id) => discogsPublic({ release_id: id }).catch((e: unknown) => e));
    let maxPause = 0;
    for (let t = 0; t < 400; t++) {
      await vi.advanceTimersByTimeAsync(1000);
      const { pausedUntil } = discogsPublicStatus();
      maxPause = Math.max(maxPause, pausedUntil - Date.now());
    }
    await Promise.all(ps);
    expect(maxPause).toBeLessThanOrEqual(60_000);
    expect(maxPause).toBeLessThanOrEqual(20_000);
    expect(discogsPublicStatus().queued).toBe(0);
  });

  it('returns to normal pacing after a success that follows failures', async () => {
    const { calls } = install((b, n) => (n <= 3 ? res(502) : res(200, HIT, { id: b.release_id })));
    const a = discogsPublic({ release_id: 1 }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5000 + 10_000 + 5000);
    await a;
    const b = discogsPublic({ release_id: 2 });
    const c = discogsPublic({ release_id: 3 });
    await vi.advanceTimersByTimeAsync(0);
    await Promise.all([b, c]);
    expect(calls.map((x) => x.release_id)).toEqual([1, 1, 1, 2, 3]);
    expect(discogsPublicStatus().pausedUntil - Date.now()).toBeLessThanOrEqual(0);
  });

  it('aborts a request after 20s and moves on', async () => {
    const fetchMock = vi.fn((_u: RequestInfo | URL, init?: RequestInit) =>
      init && String(init.body).includes('"release_id":1')
        ? new Promise<Response>(() => {}) // never settles
        : Promise.resolve(res(200, HIT)));
    __configureDiscogsPublic({ fetch: fetchMock as unknown as typeof fetch });
    const stuck = discogsPublic({ release_id: 1 }).catch((e: unknown) => e);
    const other = discogsPublic({ release_id: 2 });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    // attempt 2 of the stuck entry follows the 5s backoff; keep going until it gives up
    await vi.advanceTimersByTimeAsync(5000 + 20_000 + 10_000 + 20_000 + 5000);
    const err = (await stuck) as DiscogsPublicError;
    expect(err.status).toBe(0);
    expect(err.message).toContain('timed out');
    await expect(other).resolves.toEqual({ ok: true });
  });
});
