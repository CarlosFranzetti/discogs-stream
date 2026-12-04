import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCSVCollection } from './useCSVCollection';

const fakeFile = (content: string) => ({ text: async () => content }) as unknown as File;
const csv = (rows: string) => fakeFile(`Artist,Title,release_id\n${rows}`);

describe('useCSVCollection storage', () => {
  beforeEach(() => { localStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());

  it.each(['null', '{}', '42', '[1,2]', '[{"title":"no id"}]', '{bad'])('ignores stored value %s', (raw) => {
    localStorage.setItem('csv_collection', raw);
    const { result } = renderHook(() => useCSVCollection());
    expect(result.current.collection).toEqual([]);
  });

  it('does not crash when getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const { result } = renderHook(() => useCSVCollection());
    expect(result.current.allTracks).toEqual([]);
  });

  it('reports a quota failure on import as a save problem, not a parse error, and still loads the tracks', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    const { result } = renderHook(() => useCSVCollection());
    let tracks: unknown[] = [];
    await act(async () => { tracks = await result.current.loadCollectionCSV(csv('A,B,1')); });
    expect(tracks).toHaveLength(1);
    expect(result.current.collection).toHaveLength(1);
    expect(result.current.error).toMatch(/could not save to this device/i);
  });

  it('still reports a bad file as a parse error', async () => {
    const { result } = renderHook(() => useCSVCollection());
    await act(async () => {
      await expect(result.current.loadCollectionCSV(fakeFile(''))).rejects.toThrow('CSV file is empty');
    });
    expect(result.current.error).toBe('CSV file is empty');
  });

  it('updateTrack persists from an effect, not inside the updater', async () => {
    const { result } = renderHook(() => useCSVCollection());
    await act(async () => { await result.current.loadCollectionCSV(csv('A,B,1')); });
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    act(() => result.current.updateTrack({ ...result.current.collection[0], youtubeId: 'yt' }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('csv_collection')!)[0].youtubeId).toBe('yt');
  });

  it('a failed updateTrack save surfaces as an error instead of throwing during render', async () => {
    const { result } = renderHook(() => useCSVCollection());
    await act(async () => { await result.current.loadCollectionCSV(csv('A,B,1')); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    act(() => result.current.updateTrack({ ...result.current.collection[0], youtubeId: 'yt' }));
    expect(result.current.collection[0].youtubeId).toBe('yt');
    expect(result.current.error).toMatch(/could not save/i);
  });
});
