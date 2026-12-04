import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moveItem, undoRemoveMissing, undoRemoveOrMove, useUserPlaylists } from './useUserPlaylists';

describe('moveItem', () => {
  it('moves forwards and backwards', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('clamps out-of-range targets to the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 99)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, -5)).toEqual(['c', 'a', 'b']);
  });

  it('returns the same array when nothing moves', () => {
    const items = ['a', 'b', 'c'];
    expect(moveItem(items, 1, 1)).toBe(items);
    expect(moveItem(items, 7, 0)).toBe(items);
  });
});

describe('useUserPlaylists', () => {
  beforeEach(() => localStorage.clear());

  const setup = () => {
    const hook = renderHook(() => useUserPlaylists());
    let id = '';
    act(() => { id = hook.result.current.createPlaylist('Set opener', ['a', 'b', 'c', 'd']).id; });
    const ids = () => hook.result.current.playlists.find((p) => p.id === id)?.trackIds;
    return { hook, id, ids };
  };

  it('moveTrackById places a track before another, or at the end', () => {
    const { hook, id, ids } = setup();
    act(() => hook.result.current.moveTrackById(id, 'd', 'b'));
    expect(ids()).toEqual(['a', 'd', 'b', 'c']);
    act(() => hook.result.current.moveTrackById(id, 'a', null));
    expect(ids()).toEqual(['d', 'b', 'c', 'a']);
  });

  it('moveTrackById ignores unknown tracks and self-moves', () => {
    const { hook, id, ids } = setup();
    const before = hook.result.current.playlists;
    act(() => hook.result.current.moveTrackById(id, 'zzz', 'a'));
    act(() => hook.result.current.moveTrackById(id, 'b', 'b'));
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
    expect(hook.result.current.playlists[0]).toBe(before[0]);
  });

  it('moveTrack reorders by index', () => {
    const { hook, id, ids } = setup();
    act(() => hook.result.current.moveTrack(id, 0, 3));
    expect(ids()).toEqual(['b', 'c', 'd', 'a']);
  });

  it('setPlaylistTracks undoes a removal in place', () => {
    const { hook, id, ids } = setup();
    const snapshot = ids()!;
    act(() => hook.result.current.removeTrackFromPlaylist(id, 'b'));
    expect(ids()).toEqual(['a', 'c', 'd']);
    act(() => hook.result.current.setPlaylistTracks(id, snapshot));
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('restorePlaylist puts a deleted playlist back at its position, once', () => {
    const { hook } = setup();
    act(() => { hook.result.current.createPlaylist('Second'); });
    const [second, first] = hook.result.current.playlists;
    act(() => hook.result.current.deletePlaylist(first.id));
    expect(hook.result.current.playlists.map((p) => p.name)).toEqual(['Second']);
    act(() => hook.result.current.restorePlaylist(first, 1));
    act(() => hook.result.current.restorePlaylist(first, 1));
    expect(hook.result.current.playlists.map((p) => p.id)).toEqual([second.id, first.id]);
  });

  it('renames, and keeps the old name for a blank one', () => {
    const { hook, id } = setup();
    act(() => hook.result.current.renamePlaylist(id, '  Warm up  '));
    expect(hook.result.current.playlists[0].name).toBe('Warm up');
    act(() => hook.result.current.renamePlaylist(id, '   '));
    expect(hook.result.current.playlists[0].name).toBe('Warm up');
  });

  it('persists to localStorage', () => {
    const { hook, id } = setup();
    act(() => hook.result.current.moveTrackById(id, 'c', 'a'));
    const again = renderHook(() => useUserPlaylists());
    expect(again.result.current.playlists[0].trackIds).toEqual(['c', 'a', 'b', 'd']);
  });

  const KEY = 'discogs_stream_user_playlists_v1';
  const pl = (id: string, name: string, updatedAt: string, trackIds: string[] = []) =>
    ({ id, name, trackIds, createdAt: updatedAt, updatedAt });
  const corruptKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(`${KEY}_corrupt_`));

  it('keeps an unparsable blob under a backup key and does not write until the user changes something', () => {
    localStorage.setItem(KEY, '{not json');
    const hook = renderHook(() => useUserPlaylists());
    expect(hook.result.current.playlists).toEqual([]);
    expect(localStorage.getItem(KEY)).toBe('{not json');
    expect(corruptKeys()).toHaveLength(1);
    expect(localStorage.getItem(corruptKeys()[0])).toBe('{not json');
    act(() => { hook.result.current.createPlaylist('Fresh'); });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(1);
    expect(localStorage.getItem(corruptKeys()[0])).toBe('{not json');
  });

  it('backs up a partially valid blob and keeps its valid playlists', () => {
    localStorage.setItem(KEY, JSON.stringify([pl('pl-1', 'Good', '2026-01-01T00:00:00Z', ['a']), { id: 5 }]));
    const hook = renderHook(() => useUserPlaylists());
    expect(hook.result.current.playlists.map((p) => p.id)).toEqual(['pl-1']);
    expect(corruptKeys()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2); // untouched until a change
  });

  it('a blob that becomes unreadable mid-session does not wipe the playlists here', () => {
    localStorage.setItem(KEY, JSON.stringify([
      pl('pl-1', 'One', '2026-01-01T00:00:00Z', ['a']),
      pl('pl-2', 'Two', '2026-01-01T00:00:00Z', ['b']),
    ]));
    const hook = renderHook(() => useUserPlaylists());
    expect(hook.result.current.playlists).toHaveLength(2);
    localStorage.setItem(KEY, '{oops');
    act(() => { hook.result.current.createPlaylist('Three'); });
    expect(hook.result.current.playlists.map((p) => p.name).sort()).toEqual(['One', 'Three', 'Two']);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(3);
    expect(corruptKeys().map((k) => localStorage.getItem(k))).toContain('{oops');
  });

  it('a storage event carrying an unreadable blob changes nothing', () => {
    localStorage.setItem(KEY, JSON.stringify([pl('pl-1', 'One', '2026-01-01T00:00:00Z', ['a'])]));
    const hook = renderHook(() => useUserPlaylists());
    localStorage.setItem(KEY, '{oops');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })); });
    expect(hook.result.current.playlists.map((p) => p.id)).toEqual(['pl-1']);
  });

  it('backs an unreadable blob up once, however often the app is opened', () => {
    localStorage.setItem(KEY, '{not json');
    renderHook(() => useUserPlaylists()).unmount();
    renderHook(() => useUserPlaylists()).unmount();
    renderHook(() => useUserPlaylists()).unmount();
    expect(corruptKeys()).toHaveLength(1);
  });

  it('does not write on mount when the stored blob is fine', () => {
    localStorage.setItem(KEY, JSON.stringify([pl('pl-1', 'Good', '2026-01-01T00:00:00Z')]));
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    renderHook(() => useUserPlaylists());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('converges with another tab: adds its playlists and takes the newer copy', () => {
    const t0 = '2026-01-01T00:00:00.000Z';
    const t1 = '2026-01-02T00:00:00.000Z';
    localStorage.setItem(KEY, JSON.stringify([pl('pl-a', 'A', t0, ['x'])]));
    const hook = renderHook(() => useUserPlaylists());
    localStorage.setItem(KEY, JSON.stringify([pl('pl-b', 'B', t0), pl('pl-a', 'A renamed', t1, ['x', 'y'])]));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })); });
    const names = hook.result.current.playlists.map((p) => p.name).sort();
    expect(names).toEqual(['A renamed', 'B']);
    // a write from this tab now keeps the other tab's playlist
    act(() => { hook.result.current.createPlaylist('C'); });
    expect(JSON.parse(localStorage.getItem(KEY)!).map((p: { name: string }) => p.name).sort()).toEqual(['A renamed', 'B', 'C']);
  });

  it('a write folds in a playlist another tab saved in the meantime', () => {
    const hook = renderHook(() => useUserPlaylists());
    localStorage.setItem(KEY, JSON.stringify([pl('pl-other', 'Other tab', '2026-01-01T00:00:00.000Z')]));
    act(() => { hook.result.current.createPlaylist('Mine'); });
    expect(hook.result.current.playlists.map((p) => p.name).sort()).toEqual(['Mine', 'Other tab']);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2);
  });

  it('a playlist deleted here stays deleted when the write merges with storage', () => {
    const { hook, id } = setup();
    act(() => hook.result.current.deletePlaylist(id));
    expect(hook.result.current.playlists).toEqual([]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([]);
  });

  it('a playlist deleted in another tab is dropped here', () => {
    const { hook, id } = setup();
    localStorage.setItem(KEY, '[]');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })); });
    expect(hook.result.current.playlists.find((p) => p.id === id)).toBeUndefined();
  });

  it('reports storageError when the write fails, and clears it after a good write', () => {
    const hook = renderHook(() => useUserPlaylists());
    expect(hook.result.current.storageError).toBe(false);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    act(() => { hook.result.current.createPlaylist('Doomed'); });
    expect(hook.result.current.storageError).toBe(true);
    expect(hook.result.current.playlists).toHaveLength(1);
    spy.mockRestore();
    act(() => { hook.result.current.createPlaylist('Saved'); });
    expect(hook.result.current.storageError).toBe(false);
  });
});

describe('undoRemoveOrMove / undoRemoveMissing', () => {
  const pre = ['a', 'b', 'c', 'd'];

  it('re-inserts a removed id before its old follower, keeping edits made since', () => {
    expect(undoRemoveOrMove(['a', 'c', 'd'], pre, 'b', 'remove')).toEqual(['a', 'b', 'c', 'd']);
    // another pane appended x and removed c meanwhile
    expect(undoRemoveOrMove(['a', 'd', 'x'], pre, 'b', 'remove')).toEqual(['a', 'b', 'd', 'x']);
    // last item removed: goes back to the end
    expect(undoRemoveOrMove(['a', 'b', 'c', 'x'], pre, 'd', 'remove')).toEqual(['a', 'b', 'c', 'x', 'd']);
  });

  it('is a no-op for a remove that was already re-added elsewhere', () => {
    const cur = ['a', 'b', 'c'];
    expect(undoRemoveOrMove(cur, pre, 'b', 'remove')).toBe(cur);
  });

  it('moves an id back, or does nothing when it has been removed since', () => {
    // b was moved to the end, x added elsewhere
    expect(undoRemoveOrMove(['a', 'c', 'd', 'x', 'b'], pre, 'b', 'move')).toEqual(['a', 'b', 'c', 'd', 'x']);
    const cur = ['a', 'c', 'd'];
    expect(undoRemoveOrMove(cur, pre, 'b', 'move')).toBe(cur);
  });

  it('brings missing ids back in place without dropping later additions', () => {
    expect(undoRemoveMissing(['a', 'c', 'x'], ['a', 'm1', 'c', 'm2'], ['m1', 'm2'])).toEqual(['a', 'm1', 'c', 'm2', 'x']);
  });

  it('undoRemoveMissing keeps a reorder made since', () => {
    expect(undoRemoveMissing(['c', 'a', 'b'], ['a', 'b', 'c', 'm'], ['m'])).toEqual(['c', 'm', 'a', 'b']);
    expect(undoRemoveMissing(['b', 'a'], ['m', 'a', 'b'], ['m'])).toEqual(['b', 'm', 'a']);
  });
});
