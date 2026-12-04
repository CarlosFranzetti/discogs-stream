import { Track } from '@/types/track';

/**
 * Parses a Discogs CSV export and converts it to Track objects.
 *
 * Discogs CSV format typically includes:
 * Catalog#, Artist, Title, Label, Format, Rating, Released, release_id, etc.
 */
export function parseDiscogsCSV(csvContent: string, source: 'collection' | 'wantlist'): Track[] {
  return parseDiscogsCSVDetailed(csvContent, source).tracks;
}

/**
 * Same parse, plus the number of rows dropped because their release id was
 * already listed earlier in the file (the first row wins, so track ids stay unique).
 */
export function parseDiscogsCSVDetailed(
  csvContent: string,
  source: 'collection' | 'wantlist',
): { tracks: Track[]; duplicates: number } {
  const rows = tokenizeCSV(csvContent);

  if (rows.length === 0) {
    throw new Error('CSV file is empty');
  }

  // Parse header row
  const headers = rows[0];

  // Find column indices
  const getColumnIndex = (possibleNames: string[]): number => {
    for (const name of possibleNames) {
      const index = headers.findIndex(h =>
        h.toLowerCase().replace(/[^a-z0-9]/g, '') === name.toLowerCase().replace(/[^a-z0-9]/g, '')
      );
      if (index !== -1) return index;
    }
    return -1;
  };

  const artistIdx = getColumnIndex(['Artist', 'artist']);
  const titleIdx = getColumnIndex(['Title', 'title', 'Album']);
  const labelIdx = getColumnIndex(['Label', 'label']);
  const releasedIdx = getColumnIndex(['Released', 'released', 'Year', 'year']);
  const releaseIdIdx = getColumnIndex(['release_id', 'releaseid', 'Release ID']);
  const catalogIdx = getColumnIndex(['Catalog#', 'catalog', 'CatalogNumber']);
  const formatIdx = getColumnIndex(['Format', 'format']);

  if (artistIdx === -1 || titleIdx === -1) {
    throw new Error('CSV must contain Artist and Title columns');
  }

  const tracks: Track[] = [];
  const seenIds = new Set<string>();
  let duplicates = 0;

  // Parse data rows (skip header)
  for (let i = 1; i < rows.length; i++) {
    try {
      const values = rows[i];

      const artist = values[artistIdx]?.trim() || 'Unknown Artist';
      const title = values[titleIdx]?.trim() || 'Unknown Title';
      const label = labelIdx !== -1 ? values[labelIdx]?.trim() || 'Unknown' : 'Unknown';
      const releasedStr = releasedIdx !== -1 ? values[releasedIdx]?.trim() || '' : '';
      const releaseId = releaseIdIdx !== -1 ? parseInt(values[releaseIdIdx]?.trim() || '0') : 0;
      const catalog = catalogIdx !== -1 ? values[catalogIdx]?.trim() || '' : '';
      const format = formatIdx !== -1 ? values[formatIdx]?.trim() || '' : '';

      // Parse year from Released field (could be "YYYY", "DD Mon YYYY", etc.)
      let year = 0;
      const yearMatch = releasedStr.match(/\b(19|20)\d{2}\b/);
      if (yearMatch) {
        year = parseInt(yearMatch[0]);
      }

      // Extract genre from format if possible (e.g., "Vinyl, LP, Album, Rock")
      let genre = 'Unknown';
      if (format) {
        const formatParts = format.split(',').map(p => p.trim());
        // Common genres that might appear in format
        const genreKeywords = ['Rock', 'Pop', 'Jazz', 'Electronic', 'Hip Hop', 'Classical', 'Folk', 'Metal', 'Soul', 'Funk', 'Blues', 'Country', 'Reggae'];
        for (const part of formatParts) {
          if (genreKeywords.some(g => part.toLowerCase().includes(g.toLowerCase()))) {
            genre = part;
            break;
          }
        }
      }

      // Clean up artist name (remove Discogs numbering like (2), (3))
      const cleanArtist = artist.replace(/\s*\(\d+\)$/, '');

      const track: Track = {
        id: `csv-${source}-${releaseId || i}`,
        title,
        artist: cleanArtist,
        album: title,
        year,
        genre,
        label,
        duration: 240, // Default duration
        coverUrl: '/placeholder.svg', // No cover URL from CSV
        coverUrls: [],
        youtubeId: '', // Will be resolved later
        youtubeCandidates: [],
        discogsReleaseId: releaseId || undefined,
        country: undefined,
        workingStatus: 'pending',
        source,
      };

      if (seenIds.has(track.id)) {
        duplicates++;
        continue;
      }
      seenIds.add(track.id);
      tracks.push(track);
    } catch (err) {
      console.warn(`Failed to parse CSV line ${i + 1}:`, err);
      // Continue parsing other lines
    }
  }

  if (tracks.length === 0) {
    throw new Error('No valid tracks found in CSV file');
  }

  return { tracks, duplicates };
}

/**
 * Quote-aware CSV tokenizer: fields may contain commas, newlines (LF, CRLF or
 * CR) and doubled quotes. A leading BOM is dropped; blank records are skipped.
 */
function tokenizeCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endRow = () => {
    row.push(field);
    field = '';
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };

  for (; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      // Only at the start of a field (RFC 4180). A quote in the middle of an
      // unquoted field (12" in a title) is an ordinary character; treating it
      // as an opening quote would swallow the rest of the file.
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}
