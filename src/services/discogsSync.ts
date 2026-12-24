/**
 * Phase 3 — Discogs OAuth Diff-Sync (REQ-C4 / D-05..D-08).
 *
 *   - Remote Discogs is the source of truth.
 *   - Releases the user has removed on Discogs are SOFT-deleted by flipping
 *     working_status='non_working' on their cached rows (D-05). Rows are never
 *     hard-deleted on sync.
 *   - Likes/dislikes (user_track_preferences) are read-only from sync's POV (D-06).
 *   - Pages are upserted incrementally — a mid-sync drop leaves valid state (D-08).
 */

import type { Track } from '@/types/track';
import type { TrackCacheRow } from '@/hooks/useTrackCache';

export interface DiscogsSyncDeps {
  ownerKey: string;
  session: string;
  username: string;
  /** Builds full Track[] from raw Discogs release entries (per source). */
  releasesToTracks: (raw: unknown[], source: 'collection' | 'wantlist') => Track[];
  /** Page-by-page upsert to discogs_track_cache. */
  upsertTracks: (ownerKey: string, tracks: Track[]) => Promise<void>;
  /** Load current cached rows for diff. */
  loadTracks: (ownerKey: string) => Promise<TrackCacheRow[]>;
}

type ListSource = 'collection' | 'wantlist';

export interface SyncProgress {
  phase: 'starting' | 'collection' | 'wantlist' | 'reconciling' | 'done' | 'error';
  collected: number;
  total?: number;
  message?: string;
}

export interface SyncResult {
  ok: boolean;
  upserted: number;
  softDeleted: number;
  /** Rows that could not be written to the cloud cache (sync still counts as ok). */
  failedRows?: number;
  reconciliationPending?: boolean;
  timestampPending?: boolean;
  failedSource?: 'collection' | 'wantlist';
  error?: string;
}

async function callDiscogsApi(
  session: string,
  username: string,
  action: string,
  params: Record<string, unknown> = {}
): Promise<unknown> {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/discogs-api`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, session, username, params }),
  });
  if (!resp.ok) {
    let detail = '';
    try {
      const j = await resp.json();
      detail = j?.error || '';
    } catch {
      /* no-op */
    }
    throw new Error(`${action} failed (${resp.status}): ${detail || 'unknown'}`);
  }
  return resp.json();
}

/**
 * Runs a full diff sync. Returns counts. Idempotent — re-running just refreshes.
 */
export async function runDiscogsSync(
  deps: DiscogsSyncDeps,
  onProgress?: (p: SyncProgress) => void
): Promise<SyncResult> {
  const { ownerKey, session, username, releasesToTracks, upsertTracks, loadTracks } = deps;

  if (!ownerKey || !session || !username) {
    return { ok: false, upserted: 0, softDeleted: 0, error: 'missing_auth' };
  }

  let upserted = 0;
  let softDeleted = 0;
  let failedRows = 0;

  onProgress?.({ phase: 'starting', collected: 0 });

  try {
    // ---- Pull cached state first (so we can diff for soft-delete) ----
    const existingRows = await loadTracks(ownerKey);
    // Reconciled per source: a release that moved between wantlist and
    // collection is "removed" from the list it left.
    const existingBySource: Record<ListSource, Set<number>> = { collection: new Set(), wantlist: new Set() };
    for (const r of existingRows) {
      if ((r.source === 'collection' || r.source === 'wantlist') && typeof r.release_id === 'number' && Number.isFinite(r.release_id)) {
        existingBySource[r.source].add(r.release_id);
      }
    }

    // ---- Fetch full collection (isolated — a wantlist failure must not lose this) ----
    let collectionTracks: Track[] = [];
    let collectionOk = false;
    try {
      onProgress?.({ phase: 'collection', collected: 0 });
      const colData = (await callDiscogsApi(session, username, 'collection_full')) as {
        releases?: unknown[];
      };
      if (!Array.isArray(colData?.releases)) throw new Error('Invalid collection response');
      const collectionReleases = colData.releases;
      collectionTracks = releasesToTracks(collectionReleases, 'collection');
      collectionOk = true;
      for (let i = 0; i < collectionTracks.length; i += 100) {
        const chunk = collectionTracks.slice(i, i + 100);
        // upsertTracks throws when a chunk could not be saved (after its own
        // retry). One bad chunk must not abandon the rest of the page run.
        try {
          await upsertTracks(ownerKey, chunk);
          upserted += chunk.length;
        } catch (e) {
          failedRows += chunk.length;
          console.error('collection chunk not saved', e);
        }
        onProgress?.({ phase: 'collection', collected: upserted });
      }
    } catch (e) {
      console.error('collection sync failed', e);
    }

    // ---- Fetch full wantlist (isolated) ----
    let wantlistTracks: Track[] = [];
    let wantlistOk = false;
    try {
      onProgress?.({ phase: 'wantlist', collected: upserted });
      const wantData = (await callDiscogsApi(session, username, 'wantlist_full')) as {
        wants?: unknown[];
      };
      if (!Array.isArray(wantData?.wants)) throw new Error('Invalid wantlist response');
      const wantReleases = wantData.wants;
      wantlistTracks = releasesToTracks(wantReleases, 'wantlist');
      wantlistOk = true;
      for (let i = 0; i < wantlistTracks.length; i += 100) {
        const chunk = wantlistTracks.slice(i, i + 100);
        // upsertTracks throws when a chunk could not be saved (after its own
        // retry). One bad chunk must not abandon the rest of the page run.
        try {
          await upsertTracks(ownerKey, chunk);
          upserted += chunk.length;
        } catch (e) {
          failedRows += chunk.length;
          console.error('wantlist chunk not saved', e);
        }
        onProgress?.({ phase: 'wantlist', collected: upserted });
      }
    } catch (e) {
      console.error('wantlist sync failed', e);
    }

    if (!collectionOk && !wantlistOk) {
      const message = 'Both collection and wantlist failed to fetch';
      onProgress?.({ phase: 'error', collected: upserted, message });
      return { ok: false, upserted, softDeleted, error: message };
    }

    // ---- Reconcile: soft-delete releases removed remotely ----
    onProgress?.({ phase: 'reconciling', collected: upserted });
    const remoteBySource: Record<ListSource, Set<number>> = { collection: new Set(), wantlist: new Set() };
    for (const t of collectionTracks) {
      if (typeof t.discogsReleaseId === 'number') remoteBySource.collection.add(t.discogsReleaseId);
    }
    for (const t of wantlistTracks) {
      if (typeof t.discogsReleaseId === 'number') remoteBySource.wantlist.add(t.discogsReleaseId);
    }

    // Only reconcile when BOTH lists fetched successfully — otherwise a failed or
    // partial fetch would soft-delete releases that are actually still present.
    // A failed save may include the destination of a move between lists.
    // Preserve old rows until every replacement has been persisted.
    if (!collectionOk || !wantlistOk || failedRows > 0) {
      const failedSource = !collectionOk ? 'collection' : !wantlistOk ? 'wantlist' : undefined;
      onProgress?.({ phase: 'done', collected: upserted, message: 'Partial sync. Re-sync to retry.' });
      return { ok: true, upserted, softDeleted, failedRows, failedSource };
    } else {
      // Soft-delete goes through the edge function: discogs_track_cache is
      // RLS-locked to service_role, so the browser cannot update it (D-05).
      for (const source of ['collection', 'wantlist'] as const) {
        const other = source === 'collection' ? 'wantlist' : 'collection';
        const removed = Array.from(existingBySource[source]).filter((id) => !remoteBySource[source].has(id));
        // Gone from Discogs altogether: every row for the release goes.
        const gone = removed.filter((id) => !remoteBySource[other].has(id));
        // Still in the other list (bought from the wantlist, say): only this
        // list's rows go. This needs the source-scoped action; a function
        // build without it answers 400, and the rows are then left as they
        // are rather than risking the other list's rows.
        const moved = removed.filter((id) => remoteBySource[other].has(id));
        // Keep usable writes, but never mark the run complete without a
        // matching acknowledgement for each set of requested release IDs.
        try {
          for (const [ids, scoped] of [[gone, false], [moved, true]] as const) {
            if (ids.length === 0) continue;
            const action = scoped ? 'soft_delete_source_releases' : 'soft_delete_releases';
            const response = await callDiscogsApi(session, username, action, {
              release_ids: ids,
              ...(scoped ? { source } : {}),
            }) as { ok?: boolean; softDeleted?: number };
            if (response?.ok !== true || response.softDeleted !== ids.length) {
              throw new Error('Incomplete reconciliation');
            }
            softDeleted += ids.length;
          }
        } catch {
          onProgress?.({ phase: 'done', collected: upserted, message: 'Partial sync. Re-sync to retry.' });
          return { ok: true, upserted, softDeleted, failedRows, reconciliationPending: true };
        }
      }
    }

    // ---- Stamp last_sync_at (server-side; user_tokens is RLS-locked) ----
    try {
      const stamp = await callDiscogsApi(session, username, 'stamp_sync') as { ok?: boolean };
      if (stamp?.ok !== true) throw new Error('Unconfirmed timestamp');
    } catch {
      onProgress?.({ phase: 'done', collected: upserted, message: 'Sync time unconfirmed. Re-sync to retry.' });
      return { ok: true, upserted, softDeleted, failedRows, timestampPending: true };
    }

    onProgress?.({ phase: 'done', collected: upserted });
    return { ok: true, upserted, softDeleted, failedRows };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'sync_failed';
    onProgress?.({ phase: 'error', collected: upserted, message });
    return { ok: false, upserted, softDeleted, error: message };
  }
}

/**
 * Fetch the last sync + last rescan timestamps for display in Settings.
 * Reads via the discogs-api edge function because user_tokens is RLS-locked
 * to service_role (the browser cannot query it directly).
 */
export async function fetchSyncStatus(
  username: string,
  session: string
): Promise<{ lastSyncAt: string | null; lastRescanAt: string | null }> {
  if (!username || !session) return { lastSyncAt: null, lastRescanAt: null };
  try {
    const res = (await callDiscogsApi(session, username, 'sync_status')) as {
      lastSyncAt?: string | null;
      lastRescanAt?: string | null;
    };
    return {
      lastSyncAt: res?.lastSyncAt ?? null,
      lastRescanAt: res?.lastRescanAt ?? null,
    };
  } catch {
    return { lastSyncAt: null, lastRescanAt: null };
  }
}
