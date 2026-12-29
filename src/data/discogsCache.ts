import { isDemoTrack } from './demoCrate';
import type { Track } from '@/types/track';

const CACHE_PREFIX = 'discogs-stream:discogs-tracks';
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

export interface DiscogsTracksCache {
  discogsTracks: Track[];
  playableTracks: Track[];
  updatedAt: number;
}

function getCacheKey(username: string) {
  return `${CACHE_PREFIX}:${username}`;
}

export function readDiscogsCache(username: string): DiscogsTracksCache | null {
  if (!username || typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(getCacheKey(username));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiscogsTracksCache | null;
    if (
      !parsed ||
      !Array.isArray(parsed.discogsTracks) ||
      !Array.isArray(parsed.playableTracks)
    ) {
      localStorage.removeItem(getCacheKey(username));
      return null;
    }
    if (Date.now() - parsed.updatedAt > CACHE_TTL_MS) {
      localStorage.removeItem(getCacheKey(username));
      return null;
    }
    // Older builds could persist a demo collection alongside a real wantlist.
    // Filter on read without rewriting the stored value or extending its TTL.
    const real = (track: Track) => typeof track?.id === 'string' && !isDemoTrack(track);
    const discogsTracks = parsed.discogsTracks.filter(real);
    if (parsed.discogsTracks.length && !discogsTracks.length) return null;
    return { ...parsed, discogsTracks, playableTracks: parsed.playableTracks.filter(real) };
  } catch (error) {
    console.error('Unable to read Discogs cache', error);
    localStorage.removeItem(getCacheKey(username));
    return null;
  }
}

/**
 * Largest library kept in this cache. A track serialises to roughly 900
 * bytes and browsers allow about 5 MB per origin, so a bigger library cannot
 * fit; it is skipped before paying for the serialisation (the cloud cache
 * covers it).
 */
export const MAX_LOCALLY_CACHED_TRACKS = 4500;

export function writeDiscogsCache(
  username: string,
  discogsTracks: Track[],
  // Kept for callers; the library is stored once. `playableTracks` in the
  // stored shape stays an (empty) array so older builds can still read it.
  _playableTracks?: Track[]
) {
  if (!username || typeof window === 'undefined') return;

  try {
    const library = discogsTracks.filter(track => !isDemoTrack(track));
    if (discogsTracks.length && !library.length) return;
    if (library.length > MAX_LOCALLY_CACHED_TRACKS) {
      localStorage.removeItem(getCacheKey(username));
      return;
    }
    const payload: DiscogsTracksCache = {
      discogsTracks: library,
      playableTracks: [],
      updatedAt: Date.now(),
    };

    localStorage.setItem(getCacheKey(username), JSON.stringify(payload));
  } catch (error) {
    console.error('Unable to persist Discogs cache', error);
  }
}

export function clearDiscogsCache(username: string) {
  if (!username || typeof window === 'undefined') return;
  localStorage.removeItem(getCacheKey(username));
}
