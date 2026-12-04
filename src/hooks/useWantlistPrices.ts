import { useCallback, useEffect, useRef, useState } from 'react';
import { useMarketplace } from './useMarketplace';
import type { MarketplaceStats } from '@/types/extension';

/**
 * The marketplace stats shape returned by {@link useWantlistPrices}.
 * Re-exported here so UI code can depend on this hook without also importing
 * from `@/types/extension`.
 */
export type { MarketplaceStats };

/** Local gap between drain steps (ms). Pacing is enforced by the shared queue, so none is needed here. */
const REQUEST_INTERVAL_MS = 0;
/** A failed or dropped lookup may be requested again after this long. */
const RETRY_COOLDOWN_MS = 60_000;

/**
 * Batches Discogs marketplace price lookups for a list of releases (e.g. the
 * releases visible in a playlist / wantlist view) in a way that is safe to call
 * repeatedly from render-driven UI.
 *
 * Behavior:
 * - `requestPrices(ids)` enqueues the given release IDs. Already-fetched and
 *   already-queued IDs are deduped, so it can be called on every render / scroll
 *   without re-fetching.
 * - The queue is drained one request at a time (see {@link REQUEST_INTERVAL_MS}).
 *   Real rate-limit pacing, backoff and priorities live in `src/lib/discogsPublic.ts`;
 *   underlying fetches go through `useMarketplace().getMarketplaceStats` (which
 *   also caches) and from there through that shared queue at 'low' priority.
 * - Resolved prices are stored in a ref-backed map and a version counter is
 *   bumped so consuming components re-render and re-read via `getPriceForRelease`.
 * - `getPriceForRelease(id)` returns the cached {@link MarketplaceStats} or
 *   `null` if not yet resolved (or unavailable).
 *
 * @example
 * const { getPriceForRelease, requestPrices } = useWantlistPrices();
 * useEffect(() => { requestPrices(visibleReleaseIds); }, [visibleReleaseIds]);
 * const stats = getPriceForRelease(release.id); // MarketplaceStats | null
 */
export function useWantlistPrices(): {
  /** Returns the resolved marketplace stats for a release, or null if not (yet) available. */
  getPriceForRelease: (releaseId: number) => MarketplaceStats | null;
  /** Enqueue release IDs for throttled, deduped price resolution. Safe to call from UI. */
  requestPrices: (releaseIds: number[]) => void;
} {
  const { getMarketplaceStats } = useMarketplace();

  // Resolved prices (ref so identity is stable; state bump drives re-render).
  const priceMap = useRef<Map<number, MarketplaceStats>>(new Map());
  // IDs we've already queued or fetched — prevents duplicate work.
  const requested = useRef<Set<number>>(new Set());
  // Failed or dropped lookups may be asked for again, but not before this time.
  const retryNotBefore = useRef<Map<number, number>>(new Map());
  const queue = useRef<number[]>([]);
  const draining = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const [, setVersion] = useState(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const drain = useCallback(() => {
    if (draining.current) return;
    const next = queue.current.shift();
    if (next === undefined) return;

    draining.current = true;
    const markFailed = (id: number) => {
      requested.current.delete(id);
      retryNotBefore.current.set(id, Date.now() + RETRY_COOLDOWN_MS);
    };
    getMarketplaceStats(next)
      .then((stats) => {
        if (!mounted.current) return;
        if (stats) {
          priceMap.current.set(next, stats);
          setVersion((v) => v + 1);
        } else {
          markFailed(next);
        }
      })
      .catch(() => {
        // getMarketplaceStats already logs; the id becomes retryable after a cooldown.
        markFailed(next);
      })
      .finally(() => {
        draining.current = false;
        if (!mounted.current) return;
        if (queue.current.length > 0) {
          timer.current = setTimeout(drain, REQUEST_INTERVAL_MS);
        }
      });
  }, [getMarketplaceStats]);

  const requestPrices = useCallback((releaseIds: number[]) => {
    let added = false;
    for (const id of releaseIds) {
      if (!Number.isFinite(id) || requested.current.has(id)) continue;
      const notBefore = retryNotBefore.current.get(id);
      if (notBefore !== undefined) {
        if (Date.now() < notBefore) continue;
        retryNotBefore.current.delete(id);
      }
      requested.current.add(id);
      queue.current.push(id);
      added = true;
    }
    if (added && !draining.current) drain();
  }, [drain]);

  const getPriceForRelease = useCallback(
    (releaseId: number): MarketplaceStats | null =>
      priceMap.current.get(releaseId) ?? null,
    [],
  );

  return { getPriceForRelease, requestPrices };
}
