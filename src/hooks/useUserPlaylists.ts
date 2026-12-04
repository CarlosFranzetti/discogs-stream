import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '@/types/track';

/**
 * User-made playlists — named, ordered sets of track ids drawn from the
 * loaded library.
 *
 * Storage: localStorage only. Playlists hold ids, not track copies, so a
 * 500-track playlist costs a few KB and can never go stale against the
 * library's metadata (covers, resolved YouTube ids, durations all keep
 * coming from the live track objects). Ids that no longer resolve — a
 * release removed from the collection — are skipped at read time rather
 * than pruned, so a track that comes back reappears in place.
 *
 * The shape is deliberately the one a `user_playlists` table would take
 * (id / name / track_ids / timestamps), so moving this to Supabase later is
 * a transport change, not a remodel. See memorystate C1.
 */

const STORAGE_KEY = 'discogs_stream_user_playlists_v1';

export interface UserPlaylist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Moves one item to a new index, returning a new array. Out-of-range targets
 * clamp to the ends, so "move to position 999" lands at the bottom.
 */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length) return items;
  const target = Math.max(0, Math.min(items.length - 1, to));
  if (target === from) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * Inverse of one remove or move, applied to the list as it is NOW (which may
 * have been edited elsewhere since). `pre` is the list before the operation.
 * Remove: puts `id` back before the first of its old followers that is still
 * present (end if none); a no-op when it is already there. Move: puts `id`
 * back the same way; a no-op when it is gone. Returns the new list, or `current`
 * itself when there is nothing to do.
 */
export function undoRemoveOrMove(
  current: string[],
  pre: string[],
  id: string,
  kind: 'remove' | 'move',
): string[] {
  const present = current.includes(id);
  if (kind === 'remove' && present) return current;
  if (kind === 'move' && !present) return current;
  const rest = present ? current.filter((t) => t !== id) : current;
  const restSet = new Set(rest);
  const from = pre.indexOf(id);
  let at = rest.length;
  if (from !== -1) {
    for (let i = from + 1; i < pre.length; i++) {
      if (restSet.has(pre[i])) { at = rest.indexOf(pre[i]); break; }
    }
  }
  const next = [...rest.slice(0, at), id, ...rest.slice(at)];
  return next.length === current.length && next.every((t, i) => t === current[i]) ? current : next;
}

/**
 * Inverse of "remove missing": brings `missing` ids back in their old places
 * (per `pre`) without discarding anything added since.
 */
export function undoRemoveMissing(current: string[], pre: string[], missing: string[]): string[] {
  // The current order is kept as it is (it may have been edited since); each
  // missing id goes back in front of the first track that followed it before
  // and is still there, else right after the nearest one that preceded it.
  const next = [...current];
  const present = new Set(current);
  for (const id of missing) {
    if (present.has(id)) continue;
    const from = pre.indexOf(id);
    let at = next.length;
    if (from !== -1) {
      let placed = false;
      for (let i = from + 1; i < pre.length && !placed; i++) {
        const j = next.indexOf(pre[i]);
        if (j !== -1) { at = j; placed = true; }
      }
      // Nothing that followed it is left: go right after what preceded it.
      for (let i = from - 1; i >= 0 && !placed; i--) {
        const j = next.indexOf(pre[i]);
        if (j !== -1) { at = j + 1; placed = true; }
      }
    }
    next.splice(at, 0, id);
    present.add(id);
  }
  return next;
}

function isPlaylist(p: unknown): p is UserPlaylist {
  const q = p as Partial<UserPlaylist> | null;
  return !!q && typeof q.id === 'string' && typeof q.name === 'string' && Array.isArray(q.trackIds);
}

interface StoredRead {
  playlists: UserPlaylist[];
  /** Raw blob that could not be fully understood (kept so it can be backed up), else null. */
  unreadable: string | null;
}

function parseStored(raw: string | null): StoredRead {
  if (!raw) return { playlists: [], unreadable: null };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { playlists: [], unreadable: raw };
    const playlists = parsed.filter(isPlaylist);
    return { playlists, unreadable: playlists.length === parsed.length ? null : raw };
  } catch {
    return { playlists: [], unreadable: raw };
  }
}

/** `failed` is true when storage itself could not be read. */
function readStored(): StoredRead & { failed?: boolean } {
  try {
    return parseStored(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { playlists: [], unreadable: null, failed: true };
  }
}

/** Copies a blob that could not be understood aside, once per distinct content. */
function backUpUnreadable(raw: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${STORAGE_KEY}_corrupt_`) && localStorage.getItem(key) === raw) return true;
    }
    localStorage.setItem(`${STORAGE_KEY}_corrupt_${Date.now()}`, raw);
    return true;
  } catch {
    return false;
  }
}

function stamp(p: UserPlaylist): number {
  const t = Date.parse(p.updatedAt);
  return Number.isFinite(t) ? t : 0;
}

/**
 * Merges another copy of the playlists (`incoming`, from storage) into the
 * local list by id; the newest `updatedAt` wins. A playlist only in `incoming`
 * is another tab's work and is added, unless storage already had it and it is
 * gone here (deleted locally). A playlist only local is dropped when
 * `persisted` says storage once had it (someone deleted it) and kept when it
 * is new here. Returns `local` itself when nothing changed.
 */
function mergePlaylists(local: UserPlaylist[], incoming: UserPlaylist[], persisted: Set<string>): UserPlaylist[] {
  const inById = new Map(incoming.map((p) => [p.id, p]));
  const localIds = new Set(local.map((p) => p.id));
  let changed = false;
  const kept: UserPlaylist[] = [];
  for (const p of local) {
    const other = inById.get(p.id);
    if (!other) {
      if (persisted.has(p.id)) { changed = true; continue; }
      kept.push(p);
    } else if (stamp(other) > stamp(p)) {
      changed = true;
      kept.push(other);
    } else {
      kept.push(p);
    }
  }
  const added = incoming.filter((p) => !localIds.has(p.id) && !persisted.has(p.id));
  if (added.length) changed = true;
  return changed ? [...added, ...kept] : local;
}

export function useUserPlaylists() {
  const [initial] = useState(readStored);
  const [playlists, setPlaylistsState] = useState<UserPlaylist[]>(initial.playlists);
  const [storageError, setStorageError] = useState(false);
  // Nothing is written until the user changes something (a blob that failed to parse is never overwritten).
  const dirty = useRef(false);
  const persisted = useRef(new Set(initial.playlists.map((p) => p.id)));
  const backedUp = useRef(false);

  const setPlaylists = useCallback((updater: (prev: UserPlaylist[]) => UserPlaylist[]) => {
    dirty.current = true;
    setPlaylistsState(updater);
  }, []);

  // An unreadable stored blob is copied aside before anything can replace it.
  useEffect(() => {
    if (initial.unreadable === null || backedUp.current) return;
    backedUp.current = true;
    if (!backUpUnreadable(initial.unreadable)) setStorageError(true);
  }, [initial.unreadable]);

  useEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    // Fold in whatever another tab wrote since we last looked, then save.
    // Storage that cannot be read or understood says nothing about what was
    // deleted elsewhere: it is copied aside and the playlists here are kept.
    const stored = readStored();
    if (stored.failed) { setStorageError(true); return; }
    if (stored.unreadable !== null) backUpUnreadable(stored.unreadable);
    const merged = stored.unreadable !== null
      ? playlists
      : mergePlaylists(playlists, stored.playlists, persisted.current);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      persisted.current = new Set(merged.map((p) => p.id));
      setStorageError(false);
    } catch {
      setStorageError(true); // quota or private mode: playlists stay in memory only
    }
    if (merged !== playlists) setPlaylistsState(merged);
  }, [playlists]);

  // Another tab saved: converge instead of letting the next write erase its work.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      const stored = readStored();
      // An unreadable blob is not "every playlist was deleted elsewhere".
      if (stored.failed || stored.unreadable !== null) return;
      const incoming = stored.playlists;
      setPlaylistsState((prev) => mergePlaylists(prev, incoming, persisted.current));
      persisted.current = new Set(incoming.map((p) => p.id));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const createPlaylist = useCallback((name: string, trackIds: string[] = []): UserPlaylist => {
    const now = new Date().toISOString();
    const playlist: UserPlaylist = {
      id: `pl-${crypto.randomUUID()}`,
      name: name.trim() || 'Untitled playlist',
      trackIds: [...new Set(trackIds)],
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists((prev) => [playlist, ...prev]);
    return playlist;
  }, [setPlaylists]);

  const renamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: new Date().toISOString() } : p
      )
    );
  }, [setPlaylists]);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, [setPlaylists]);

  /** Appends; adding a track already in the playlist is a no-op, not a duplicate. */
  const addTrackToPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId && !p.trackIds.includes(trackId)
          ? { ...p, trackIds: [...p.trackIds, trackId], updatedAt: new Date().toISOString() }
          : p
      )
    );
  }, [setPlaylists]);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((t) => t !== trackId), updatedAt: new Date().toISOString() }
          : p
      )
    );
  }, [setPlaylists]);

  /** Adds many at once (e.g. "save these filter results as a playlist"). */
  const addTracksToPlaylist = useCallback((playlistId: string, trackIds: string[]) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? {
              ...p,
              trackIds: [...p.trackIds, ...trackIds.filter((id) => !p.trackIds.includes(id))],
              updatedAt: new Date().toISOString(),
            }
          : p
      )
    );
  }, [setPlaylists]);

  /**
   * Reorders one track. Indices are positions in `trackIds` — callers that
   * show a resolved (library-filtered) list should use moveTrackById instead,
   * because unresolved ids make the two index spaces differ.
   */
  const moveTrack = useCallback((playlistId: string, from: number, to: number) => {
    setPlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const trackIds = moveItem(p.trackIds, from, to);
        return trackIds === p.trackIds ? p : { ...p, trackIds, updatedAt: new Date().toISOString() };
      })
    );
  }, [setPlaylists]);

  /**
   * Moves `trackId` so it sits where `beforeTrackId` is now (or to the end
   * when `beforeTrackId` is null). Id-based, so it is safe against ids that
   * do not currently resolve to a library track.
   */
  const moveTrackById = useCallback(
    (playlistId: string, trackId: string, beforeTrackId: string | null) => {
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id !== playlistId || trackId === beforeTrackId) return p;
          if (!p.trackIds.includes(trackId)) return p;
          const without = p.trackIds.filter((id) => id !== trackId);
          const at = beforeTrackId === null ? -1 : without.indexOf(beforeTrackId);
          const trackIds =
            at === -1 ? [...without, trackId] : [...without.slice(0, at), trackId, ...without.slice(at)];
          if (trackIds.every((id, i) => id === p.trackIds[i])) return p;
          return { ...p, trackIds, updatedAt: new Date().toISOString() };
        })
      );
    },
    [setPlaylists]
  );

  /** Replaces the whole track list — what Undo uses to put a removal back in place. */
  const setPlaylistTracks = useCallback((playlistId: string, trackIds: string[]) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: [...new Set(trackIds)], updatedAt: new Date().toISOString() }
          : p
      )
    );
  }, [setPlaylists]);

  /** Puts a deleted playlist back at its old position (Undo for delete). */
  const restorePlaylist = useCallback((playlist: UserPlaylist, index = 0) => {
    setPlaylists((prev) => {
      if (prev.some((p) => p.id === playlist.id)) return prev;
      const at = Math.max(0, Math.min(prev.length, index));
      return [...prev.slice(0, at), playlist, ...prev.slice(at)];
    });
  }, [setPlaylists]);

  /**
   * Resolves a playlist to real Track objects, in the playlist's own order.
   * Ids with no matching track are skipped (removed from the library, not
   * yet loaded) rather than rendered as blanks.
   */
  const resolvePlaylist = useCallback((playlist: UserPlaylist, library: Track[]): Track[] => {
    const byId = new Map(library.map((t) => [t.id, t]));
    return playlist.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t);
  }, []);

  return {
    playlists,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    moveTrack,
    moveTrackById,
    setPlaylistTracks,
    restorePlaylist,
    resolvePlaylist,
    storageError,
  };
}
