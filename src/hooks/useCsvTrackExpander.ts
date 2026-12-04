import { useCallback } from 'react';
import { Track } from '@/types/track';
import { discogsPublic } from '@/lib/discogsPublic';
import { parseDiscogsDurationToSeconds, extractYouTubeIdsFromDiscogsRelease } from '@/lib/discogs';


interface DiscogsPublicRelease {
  id: number;
  title?: string;
  year?: number;
  country?: string;
  thumb?: string;
  cover_image?: string;
  images?: Array<{ uri?: string; type?: string }>;
  artists?: Array<{ name: string }>;
  genres?: string[];
  styles?: string[];
  labels?: Array<{ name: string }>;
  tracklist?: Array<{
    position?: string;
    title?: string;
    duration?: string;
    type_?: string;
    artists?: Array<{ name: string }>;
  }>;
  videos?: Array<{ uri?: string; title?: string }>;
}

async function fetchReleaseDetails(releaseId: number): Promise<DiscogsPublicRelease | null> {
  try {
    // 'high': a release lookup is what turns an album into playable tracks.
    return await discogsPublic<DiscogsPublicRelease>({ release_id: releaseId }, 'high');
  } catch {
    return null;
  }
}

export interface ExpandAllResult {
  tracks: Track[];
  /** Releases whose details could not be fetched (not releases with no playable tracklist). */
  failedReleaseIds: number[];
}

/**
 * Expands a CSV release-level Track into individual per-track entries
 * by fetching the full tracklist from the Discogs public API.
 */
export function useCsvTrackExpander() {
  const expandReleaseDetailed = useCallback(async (
    releasePlaceholder: Track,
  ): Promise<{ tracks: Track[]; failed: boolean }> => {
    const releaseId = releasePlaceholder.discogsReleaseId;
    if (!releaseId) return { tracks: [releasePlaceholder], failed: false };

    const details = await fetchReleaseDetails(releaseId);
    if (!details) return { tracks: [releasePlaceholder], failed: true };

    const tracklist = Array.isArray(details.tracklist) ? details.tracklist : [];
    const playableTracks = tracklist.filter(
      (t) => (!t.type_ || t.type_ === 'track') && t.title?.trim()
    );

    if (playableTracks.length === 0) return { tracks: [releasePlaceholder], failed: false };

    // Cover art
    const coverUrls = (details.images || [])
      .map((img) => img.uri || '')
      .filter(Boolean)
      .slice(0, 4);
    const coverUrl = coverUrls[0] || details.cover_image || details.thumb || releasePlaceholder.coverUrl;

    // YouTube IDs from release videos field (quota-free)
    const releaseVideoIds = extractYouTubeIdsFromDiscogsRelease(details);

    const album = details.title || releasePlaceholder.album;
    const year = details.year || releasePlaceholder.year;
    const genre =
      details.genres?.[0] || details.styles?.[0] || releasePlaceholder.genre;
    const label = details.labels?.[0]?.name || releasePlaceholder.label;
    const country = details.country || releasePlaceholder.country;
    const source = releasePlaceholder.source;
    const cleanName = (name: string) => name.replace(/\s*\(\d+\)$/, '');
    const albumArtist = details.artists?.[0]?.name
      ? cleanName(details.artists[0].name)
      : releasePlaceholder.artist;

    const tracks: Track[] = [];
    // Positions are reserved up front so a fallback for a blank position can
    // never take one that a real position (anywhere in the release) uses.
    const taken = new Set(playableTracks.map((t) => (t.position || '').trim()).filter(Boolean));
    const seenReal = new Set<string>();
    const uniquePosition = (base: string): string => {
      let candidate = base;
      for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
      return candidate;
    };
    let idx = 0;
    for (const t of playableTracks) {
      const title = (t.title || '').trim();
      const pos = (t.position || '').trim();
      // First use of a real position keeps it unchanged (ids are stored in playlists).
      let position: string;
      if (pos) {
        position = seenReal.has(pos) ? uniquePosition(pos) : pos;
        seenReal.add(pos);
      } else {
        position = uniquePosition(String(idx + 1));
      }
      taken.add(position);
      const duration = parseDiscogsDurationToSeconds(t.duration || '') ?? 240;
      const trackArtist = t.artists?.[0]?.name
        ? cleanName(t.artists[0].name)
        : albumArtist;

      // Assign the first release video ID to track 1, etc. (best-effort mapping)
      const youtubeId = releaseVideoIds[idx] || '';

      tracks.push({
        id: `${source}-${releaseId}-${position}`,
        title,
        artist: trackArtist,
        album,
        year,
        genre,
        label,
        duration,
        coverUrl,
        coverUrls: coverUrls.length > 0 ? coverUrls : (coverUrl ? [coverUrl] : []),
        youtubeId,
        youtubeCandidates: youtubeId ? [youtubeId] : [],
        discogsReleaseId: releaseId,
        discogsTrackPosition: position,
        country,
        workingStatus: youtubeId ? 'working' : 'pending',
        source,
      });
      idx++;
    }

    return { tracks, failed: false };
  }, []);

  const expandRelease = useCallback(
    async (releasePlaceholder: Track): Promise<Track[]> =>
      (await expandReleaseDetailed(releasePlaceholder)).tracks,
    [expandReleaseDetailed],
  );

  /**
   * Expand an array of release-level tracks into per-track entries and report
   * which releases could not be fetched. Rate limiting, priorities and retries
   * are handled by the shared queue in `src/lib/discogsPublic.ts` (one request
   * in flight globally); the 3 workers below only keep that queue fed.
   */
  const expandAllDetailed = useCallback(
    async (
      releaseTracks: Track[],
      onProgress?: (expanded: Track[], done: number, total: number) => void,
    ): Promise<ExpandAllResult> => {
      const result: Track[] = [];
      const failedReleaseIds: number[] = [];
      const seen = new Set<number>();
      const unique = releaseTracks.filter((p) => {
        const rid = p.discogsReleaseId;
        if (!rid) return true;
        if (seen.has(rid)) return false;
        seen.add(rid);
        return true;
      });

      const CONCURRENCY = 3;
      let cursor = 0;
      let completed = 0;

      const runOne = async () => {
        while (cursor < unique.length) {
          const idx = cursor++;
          const placeholder = unique[idx];
          const { tracks, failed } = await expandReleaseDetailed(placeholder);
          if (failed && placeholder.discogsReleaseId) failedReleaseIds.push(placeholder.discogsReleaseId);
          result.push(...tracks);
          completed++;
          onProgress?.(result, completed, unique.length);
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, unique.length) }, runOne)
      );

      return { tracks: result, failedReleaseIds };
    },
    [expandReleaseDetailed],
  );

  /** Same as {@link expandAllDetailed} but returns only the tracks (failed releases keep their placeholder). */
  const expandAll = useCallback(
    async (
      releaseTracks: Track[],
      onProgress?: (expanded: Track[], done: number, total: number) => void,
    ): Promise<Track[]> => (await expandAllDetailed(releaseTracks, onProgress)).tracks,
    [expandAllDetailed],
  );

  return { expandRelease, expandAll, expandAllDetailed };
}
