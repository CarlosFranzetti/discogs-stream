import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Track } from '@/types/track';

const CSV_OWNER_KEY_STORAGE = 'discogs_stream_owner_key';

export type WorkingStatus = 'working' | 'non_working' | 'pending';

export interface TrackCacheRow {
  owner_key: string;
  source: 'collection' | 'wantlist' | 'similar';
  track_id: string;
  release_id: number | null;
  track_position: string | null;
  artist: string;
  title: string;
  album: string | null;
  genre: string | null;
  label: string | null;
  year: number | null;
  country: string | null;
  cover1: string | null;
  cover2: string | null;
  cover3: string | null;
  cover4: string | null;
  youtube1: string | null;
  youtube2: string | null;
  working_status: WorkingStatus;
  duration: number | null;
}

function getOrCreateCsvOwnerKey(): string {
  const stored = localStorage.getItem(CSV_OWNER_KEY_STORAGE);
  if (stored) return stored;
  const key = `csv-${crypto.randomUUID()}`;
  localStorage.setItem(CSV_OWNER_KEY_STORAGE, key);
  return key;
}

export function resolveOwnerKey(discogsUsername?: string): string {
  if (discogsUsername && discogsUsername.trim()) {
    return discogsUsername.trim();
  }
  return getOrCreateCsvOwnerKey();
}

function getTrackCovers(track: Track): string[] {
  const base = Array.isArray(track.coverUrls) ? track.coverUrls : [];
  const withPrimary = track.coverUrl && !base.includes(track.coverUrl) ? [track.coverUrl, ...base] : base;
  return withPrimary.filter(Boolean).slice(0, 4);
}

function getTrackVideos(track: Track): string[] {
  const base = Array.isArray(track.youtubeCandidates) ? track.youtubeCandidates : [];
  const withPrimary = track.youtubeId && !base.includes(track.youtubeId) ? [track.youtubeId, ...base] : base;
  return withPrimary.filter(Boolean).slice(0, 2);
}

function inferWorkingStatus(track: Track): WorkingStatus {
  if (track.workingStatus) return track.workingStatus;
  return track.youtubeId ? 'working' : 'pending';
}

/** The persisted columns of one track (everything except owner_key / updated_at). */
export type CacheFields = Omit<TrackCacheRow, 'owner_key'>;

/** The one mapping from a Track to the row sent to `track-cache` (shared by upsert and the signature). */
export function trackToCacheFields(track: Track): CacheFields {
  const covers = getTrackCovers(track);
  const videos = getTrackVideos(track);
  return {
    source: track.source,
    track_id: track.id,
    release_id: track.discogsReleaseId ?? null,
    track_position: track.discogsTrackPosition ?? null,
    artist: track.artist,
    title: track.title,
    album: track.album,
    genre: track.genre,
    label: track.label,
    year: track.year || null,
    country: track.country ?? null,
    cover1: covers[0] || null,
    cover2: covers[1] || null,
    cover3: covers[2] || null,
    cover4: covers[3] || null,
    youtube1: videos[0] || null,
    youtube2: videos[1] || null,
    working_status: inferWorkingStatus(track),
    duration: track.duration && track.duration !== 240 ? track.duration : null,
  };
}

// Mirrors the normalisation `supabase/functions/track-cache` applies before storing.
const TEXT_MAX = 500;
const URL_MAX = 1000;
const num = (v: unknown): number | null => (Number.isFinite(Number(v)) ? Number(v) : null);
const clip = (v: string | null | undefined): string | null => (v === undefined || v === null ? null : v.slice(0, TEXT_MAX));
const url = (v: string | null | undefined): string | null => (v === undefined || v === null || v.length > URL_MAX ? null : v);

function signatureOf(f: CacheFields): string {
  const duration = num(f.duration);
  return JSON.stringify([
    f.source,
    String(f.track_id || '').trim(),
    num(f.release_id),
    f.track_position ?? null,
    String(f.artist || '').trim().slice(0, TEXT_MAX),
    String(f.title || '').trim().slice(0, TEXT_MAX),
    clip(f.album), clip(f.genre), clip(f.label),
    num(f.year),
    f.country ?? null,
    url(f.cover1), url(f.cover2), url(f.cover3), url(f.cover4),
    f.youtube1 ?? null, f.youtube2 ?? null,
    f.working_status || 'pending',
    duration !== null && duration > 0 ? duration : null,
  ]);
}

/** The persisted projection of a track as one comparable string. */
export function trackCacheSignature(track: Track): string {
  return signatureOf(trackToCacheFields(track));
}

/** The same projection for a row loaded from the cloud. Equal strings mean the cloud already holds this track exactly as it is in memory. */
export function rowCacheSignature(row: TrackCacheRow): string {
  return signatureOf(row);
}

// The track-cache edge fn requires proof of ownership for writes/deletes on
// username-keyed rows (csv-* capability keys pass without one). Same storage
// key as useDiscogsAuth — read lazily so OAuth login/logout is always current.
function readDiscogsSessionToken(): string | null {
  try {
    const raw = localStorage.getItem('discogs_session_v2');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.session === 'string' ? parsed.session : null;
  } catch {
    return null;
  }
}

export function useTrackCache() {
  const upsertTracks = useCallback(async (ownerKey: string, tracks: Track[]) => {
    if (!ownerKey || tracks.length === 0) return;

    const rows = tracks.map((track) => ({ owner_key: ownerKey, ...trackToCacheFields(track) }));

    // De-duplicate by track_id (last wins): one batch holding the same key twice
    // makes the upsert fail outright ("cannot affect row a second time").
    const items = [...new Map(rows.map((r) => [r.track_id, r])).values()];

    // Chunked so enormous collections don't ship one multi-MB request — the DB
    // ingests 500 rows at a time, sequentially, with no cap on total size.
    const CHUNK_SIZE = 500;
    const session = readDiscogsSessionToken();
    const chunkCount = Math.ceil(items.length / CHUNK_SIZE);
    let failedRows = 0;

    const send = async (chunk: typeof items): Promise<string | null> => {
      try {
        const { data, error } = await supabase.functions.invoke('track-cache', {
          body: { action: 'upsert', items: chunk, session },
        });
        if (error) return error.message || 'invoke error';
        if (data?.error) return String(data.error);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'invoke threw';
      }
    };

    for (let c = 0; c < chunkCount; c++) {
      const chunk = items.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
      let failure = await send(chunk);
      if (failure) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        failure = await send(chunk);
      }
      if (failure) {
        failedRows += chunk.length;
        console.error(`track-cache upsert chunk ${c + 1}/${chunkCount} (${chunk.length} rows) failed: ${failure}`);
      }
    }

    if (failedRows > 0) {
      throw new Error(`track-cache upsert failed for ${failedRows} of ${items.length} rows`);
    }
  }, []);

  /**
   * Rows for an owner, with `ok: false` when the cloud could not be read. An
   * unreadable cloud is not an empty one: callers that decide what to save or
   * look up from "the cloud has nothing" must use this, not `loadTracks`.
   */
  const loadTracksResult = useCallback(
    async (ownerKey: string, source?: Track['source']): Promise<{ rows: TrackCacheRow[]; ok: boolean }> => {
      if (!ownerKey) return { rows: [], ok: true };
      try {
        const { data, error } = await supabase.functions.invoke('track-cache', {
          body: {
            action: 'get',
            owner_key: ownerKey,
            source,
          },
        });
        if (error) return { rows: [], ok: false };
        return { rows: (data?.rows || []) as TrackCacheRow[], ok: true };
      } catch {
        return { rows: [], ok: false };
      }
    },
    [],
  );

  /** Rows for an owner; an unreadable cloud reads as no rows. */
  const loadTracks = useCallback(
    async (ownerKey: string, source?: Track['source']): Promise<TrackCacheRow[]> =>
      (await loadTracksResult(ownerKey, source)).rows,
    [loadTracksResult],
  );

  /**
   * Fills tracks from cached rows. Returns the SAME array when nothing changed
   * and the SAME object for every track that did not change. In-memory
   * candidates and covers (newer than the load-time snapshot) are never
   * replaced by the row's; the row only fills what the track lacks.
   */
  const applyCachedMetadata = useCallback((tracks: Track[], rows: TrackCacheRow[]): Track[] => {
    if (!tracks.length || !rows.length) return tracks;

    const byTrackId = new Map(rows.map((row) => [row.track_id, row]));
    let anyChanged = false;

    const next = tracks.map((track) => {
      const row = byTrackId.get(track.id);
      if (!row) return track;

      const rowCovers = [row.cover1, row.cover2, row.cover3, row.cover4].filter(Boolean) as string[];
      const rowCandidates = [row.youtube1, row.youtube2].filter(Boolean) as string[];

      const country = track.country || row.country || undefined;
      const coverUrl = track.coverUrl && track.coverUrl !== '/placeholder.svg' ? track.coverUrl : rowCovers[0] || track.coverUrl;
      const coverUrls = track.coverUrls && track.coverUrls.length > 0 ? track.coverUrls : rowCovers.length > 0 ? rowCovers : track.coverUrls;
      const youtubeId = track.youtubeId || row.youtube1 || '';
      const youtubeCandidates =
        track.youtubeCandidates && track.youtubeCandidates.length > 0
          ? track.youtubeCandidates
          : rowCandidates.length > 0 ? rowCandidates : track.youtubeCandidates;
      // A live 'working' status is a fresher verifier result than the cached row —
      // never downgrade it (re-applying cache mid-import used to dim resolved tracks).
      const workingStatus = track.workingStatus === 'working' ? 'working' : row.working_status || track.workingStatus;
      const duration = row.duration && row.duration > 0 ? row.duration : track.duration;

      if (
        country === track.country && coverUrl === track.coverUrl && coverUrls === track.coverUrls &&
        youtubeId === track.youtubeId && youtubeCandidates === track.youtubeCandidates &&
        workingStatus === track.workingStatus && duration === track.duration
      ) return track;

      anyChanged = true;
      return { ...track, country, coverUrl, coverUrls, youtubeId, youtubeCandidates, workingStatus, duration };
    });

    return anyChanged ? next : tracks;
  }, []);

  const deleteTracks = useCallback(async (ownerKey: string) => {
    if (!ownerKey) return;
    const { error } = await supabase.functions.invoke('track-cache', {
      body: { action: 'delete', owner_key: ownerKey, session: readDiscogsSessionToken() },
    });
    // The caller reports this: a delete that did not happen must not look done.
    if (error) throw new Error('track-cache delete failed');
  }, []);

  return {
    upsertTracks,
    loadTracks,
    loadTracksResult,
    applyCachedMetadata,
    deleteTracks,
  };
}
