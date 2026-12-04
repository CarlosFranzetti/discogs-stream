import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { Track } from '@/types/track';
import { parseDiscogsCSV } from '@/lib/csvParser';

const STORAGE_KEY_COLLECTION = 'csv_collection';
const STORAGE_KEY_WANTLIST = 'csv_wantlist';

const SAVE_FAILED = 'Could not save to this device (storage is full or blocked). The library works until you close the tab.';

/** Stored tracks, or [] when storage is blocked, unparsable or not an array of objects with a string id. */
function readTracks(key: string): Track[] {
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    const ok = parsed.every(
      (t) => typeof t === 'object' && t !== null && typeof (t as { id?: unknown }).id === 'string',
    );
    return ok ? (parsed as Track[]) : [];
  } catch (e) {
    console.error(`Failed to read ${key} from storage`, e);
    return [];
  }
}

/** Returns false when the write failed (quota, private mode, blocked storage). */
function writeTracks(key: string, tracks: Track[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(tracks));
    return true;
  } catch (e) {
    console.error(`Failed to save ${key} to storage`, e);
    return false;
  }
}

function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage blocked: nothing stored to remove */
  }
}

export function useCSVCollection() {
  const [collection, setCollection] = useState<Track[]>(() => readTracks(STORAGE_KEY_COLLECTION));
  const [wantlist, setWantlist] = useState<Track[]>(() => readTracks(STORAGE_KEY_WANTLIST));

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // updateTrack marks a list dirty; the effects below persist it outside the state updater.
  const dirty = useRef({ collection: false, wantlist: false });

  useEffect(() => {
    if (!dirty.current.collection) return;
    dirty.current.collection = false;
    if (!writeTracks(STORAGE_KEY_COLLECTION, collection)) setError(SAVE_FAILED);
  }, [collection]);

  useEffect(() => {
    if (!dirty.current.wantlist) return;
    dirty.current.wantlist = false;
    if (!writeTracks(STORAGE_KEY_WANTLIST, wantlist)) setError(SAVE_FAILED);
  }, [wantlist]);

  const loadCSV = useCallback(
    async (
      file: File,
      source: 'collection' | 'wantlist',
      key: string,
      set: (t: Track[]) => void,
    ): Promise<Track[]> => {
      setIsLoading(true);
      setError(null);
      try {
        let tracks: Track[];
        try {
          const content = await file.text();
          tracks = parseDiscogsCSV(content, source);
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : 'Failed to parse CSV file';
          setError(errorMessage);
          throw new Error(errorMessage);
        }
        dirty.current[source] = false;
        set(tracks);
        if (!writeTracks(key, tracks)) setError(SAVE_FAILED);
        return tracks;
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  const loadCollectionCSV = useCallback(
    (file: File) => loadCSV(file, 'collection', STORAGE_KEY_COLLECTION, setCollection),
    [loadCSV],
  );

  const loadWantlistCSV = useCallback(
    (file: File) => loadCSV(file, 'wantlist', STORAGE_KEY_WANTLIST, setWantlist),
    [loadCSV],
  );

  const clearCollection = useCallback(() => {
    removeKey(STORAGE_KEY_COLLECTION);
    setCollection([]);
  }, []);

  const clearWantlist = useCallback(() => {
    removeKey(STORAGE_KEY_WANTLIST);
    setWantlist([]);
  }, []);

  const clearAll = useCallback(() => {
    clearCollection();
    clearWantlist();
  }, [clearCollection, clearWantlist]);

  const updateTrack = useCallback((updatedTrack: Track) => {
    // Update in collection if exists
    setCollection(prev => {
      const idx = prev.findIndex(t => t.id === updatedTrack.id);
      if (idx === -1) return prev;
      const newCollection = [...prev];
      newCollection[idx] = updatedTrack;
      dirty.current.collection = true;
      return newCollection;
    });

    // Update in wantlist if exists
    setWantlist(prev => {
      const idx = prev.findIndex(t => t.id === updatedTrack.id);
      if (idx === -1) return prev;
      const newWantlist = [...prev];
      newWantlist[idx] = updatedTrack;
      dirty.current.wantlist = true;
      return newWantlist;
    });
  }, []);

  const hasCSVData = collection.length > 0 || wantlist.length > 0;

  const allTracks = useMemo(() => [...collection, ...wantlist], [collection, wantlist]);

  return {
    collection,
    wantlist,
    allTracks,
    hasCSVData,
    isLoading,
    error,
    loadCollectionCSV,
    loadWantlistCSV,
    clearCollection,
    clearWantlist,
    clearAll,
    updateTrack,
  };
}
