import { describe, it, expect } from 'vitest';
import { parseDiscogsCSV, parseDiscogsCSVDetailed } from './csvParser';

describe('parseDiscogsCSV', () => {
  it('should parse a basic CSV with headers', () => {
    const csvContent = `Catalog Number,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added,Collection Media Condition,Collection Sleeve Condition,Collection Notes
XL-001,"The Prodigy","Music For The Jilted Generation",XL Recordings,2 × Vinyl,5.0,1994,1234567,Uncategorized,2023-01-15,Mint (M),Near Mint (NM),"Great album"`;

    const tracks = parseDiscogsCSV(csvContent, 'collection');

    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      artist: 'The Prodigy',
      title: 'Music For The Jilted Generation',
      source: 'collection',
      discogsReleaseId: 1234567,
    });
    expect(tracks[0].id).toBe('csv-collection-1234567');
  });

  it('should handle missing release_id by using row index', () => {
    const csvContent = `Artist,Title,Label,Released
The Beatles,Abbey Road,Apple Records,1969`;

    const tracks = parseDiscogsCSV(csvContent, 'wantlist');

    expect(tracks).toHaveLength(1);
    expect(tracks[0].id).toBe('csv-wantlist-1'); // Row index starts at 1 (after header)
    expect(tracks[0].artist).toBe('The Beatles');
    expect(tracks[0].title).toBe('Abbey Road');
  });

  it('should handle quoted fields with commas', () => {
    const csvContent = `Artist,Title,Label
"Various Artists","Compilation, Vol. 1",Label Records`;

    const tracks = parseDiscogsCSV(csvContent, 'collection');

    expect(tracks).toHaveLength(1);
    expect(tracks[0].artist).toBe('Various Artists');
    expect(tracks[0].title).toBe('Compilation, Vol. 1');
  });

  it('should throw error on empty CSV', () => {
    expect(() => parseDiscogsCSV('', 'collection')).toThrow('CSV file is empty');
  });

  it('should throw error on CSV with only headers', () => {
    const csvContent = `Artist,Title,Label,Released`;
    expect(() => parseDiscogsCSV(csvContent, 'collection')).toThrow('No valid tracks found in CSV file');
  });

  it('should parse multiple rows', () => {
    const csvContent = `Artist,Title,Label,Released,release_id
Pink Floyd,The Wall,Columbia,1979,123456
Led Zeppelin,IV,Atlantic,1971,654321`;

    const tracks = parseDiscogsCSV(csvContent, 'collection');

    expect(tracks).toHaveLength(2);
    expect(tracks[0].artist).toBe('Pink Floyd');
    expect(tracks[1].artist).toBe('Led Zeppelin');
    expect(tracks[0].discogsReleaseId).toBe(123456);
    expect(tracks[1].discogsReleaseId).toBe(654321);
  });

  it('keeps a quoted newline inside one record (reviewer probe)', () => {
    const csv = 'Artist,Title,release_id,Notes\nFoo,Bar,111,"line one\nx"\nBaz,Qux,222,plain\n';
    const tracks = parseDiscogsCSV(csv, 'collection');
    expect(tracks.map((t) => [t.id, t.artist, t.title])).toEqual([
      ['csv-collection-111', 'Foo', 'Bar'],
      ['csv-collection-222', 'Baz', 'Qux'],
    ]);
  });

  it('treats a quote in the middle of an unquoted field as an ordinary character', () => {
    const rows = Array.from({ length: 50 }, (_, i) => `Artist ${i},Tune ${i},${1000 + i},x`);
    rows[2] = 'Artist 2,Foo 12" Remix,1002,x';
    const tracks = parseDiscogsCSV(`Artist,Title,release_id,Notes\n${rows.join('\n')}\n`, 'collection');
    expect(tracks).toHaveLength(50);
    expect(tracks[2].title).toBe('Foo 12" Remix');
    expect(tracks[49].id).toBe('csv-collection-1049');
  });

  it('handles doubled quotes, commas, CRLF, a BOM and a trailing newline', () => {
    const csv = '\uFEFFArtist,Title,release_id\r\n"A, B","He said ""hi""",5\r\nC,D,6\r\n';
    const tracks = parseDiscogsCSV(csv, 'wantlist');
    expect(tracks).toHaveLength(2);
    expect(tracks[0].artist).toBe('A, B');
    expect(tracks[0].title).toBe('He said "hi"');
    expect(tracks[1].id).toBe('csv-wantlist-6');
  });

  it('handles CRLF inside a quoted field', () => {
    const csv = 'Artist,Title,release_id,Notes\r\nA,B,1,"x\r\ny"\r\nC,D,2,z';
    expect(parseDiscogsCSV(csv, 'collection').map((t) => t.id)).toEqual(['csv-collection-1', 'csv-collection-2']);
  });

  it('keeps the first row of a release listed twice and counts the duplicate', () => {
    const csv = 'Artist,Title,release_id\nA,First,5\nA,Second,5\nB,Other,6';
    const { tracks, duplicates } = parseDiscogsCSVDetailed(csv, 'collection');
    expect(duplicates).toBe(1);
    expect(tracks.map((t) => [t.id, t.title])).toEqual([['csv-collection-5', 'First'], ['csv-collection-6', 'Other']]);
    expect(new Set(tracks.map((t) => t.id)).size).toBe(tracks.length);
    expect(parseDiscogsCSV(csv, 'collection')).toHaveLength(2);
  });

  it('skips blank lines between records', () => {
    const csv = 'Artist,Title,release_id\n\nA,B,1\n\n\nC,D,2\n';
    expect(parseDiscogsCSV(csv, 'collection')).toHaveLength(2);
  });
});
