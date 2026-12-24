import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useDiscogsSync } from './useDiscogsSync';
import { fetchSyncStatus, runDiscogsSync, type SyncResult } from '@/services/discogsSync';

vi.mock('@/services/discogsSync', () => ({ fetchSyncStatus: vi.fn(), runDiscogsSync: vi.fn() }));
vi.mock('@/hooks/useTrackCache', () => ({ useTrackCache: () => ({ upsertTracks: vi.fn(), loadTracks: vi.fn() }) }));

const ok = { ok: true, upserted: 1, softDeleted: 0 };
const status = { lastSyncAt: 'new', lastRescanAt: null };
const merge = vi.fn();
function props(username: string) {
  return { username, ownerKey: username, session: 'test', releasesToTracks: () => [], onSyncResult: merge };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchSyncStatus).mockResolvedValue(status);
});

it('starts the next empty library and ignores progress and completion from the old account', async () => {
  let finish!: (result: SyncResult) => void;
  let next!: (result: SyncResult) => void;
  vi.mocked(runDiscogsSync)
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { next = resolve; }));
  const hook = renderHook(name => useDiscogsSync({ ...props(name), cacheStatus: 'empty' }), { initialProps: 'a' });
  const stale = hook.result.current.syncNow;
  hook.rerender('b');
  expect(runDiscogsSync).toHaveBeenCalledTimes(2);
  await act(async () => {
    vi.mocked(runDiscogsSync).mock.calls[0][1]?.({ phase: 'done', collected: 42 });
    finish(ok);
    await stale();
  });
  expect(hook.result.current.isSyncing).toBe(true);
  expect(hook.result.current.progress?.collected).toBe(0);
  expect(merge).not.toHaveBeenCalled();
  await act(async () => { next(ok); });
  expect(merge).toHaveBeenCalledOnce();
  expect(runDiscogsSync).toHaveBeenCalledTimes(2);
  hook.unmount();
});

it('ignores a delayed timestamp after session replacement and clears on logout', async () => {
  let finish!: (value: typeof status) => void;
  vi.mocked(fetchSyncStatus).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const hook = renderHook(session => useDiscogsSync({ ...props('a'), session }), { initialProps: 'first' });
  hook.rerender('second');
  await act(async () => { finish({ ...status, lastSyncAt: 'old' }); });
  expect(hook.result.current.lastSyncAt).toBe('new');
  hook.rerender('');
  expect(hook.result.current.lastSyncAt).toBeNull();
  hook.unmount();
});

it('unlocks manual retry after an unexpected rejection without displaying raw errors', async () => {
  vi.mocked(runDiscogsSync).mockRejectedValueOnce(new Error('private detail')).mockResolvedValueOnce(ok);
  const hook = renderHook(() => useDiscogsSync(props('a')));
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current).toMatchObject({ isSyncing: false, error: 'sync_failed' });
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current.error).toBeNull();
  expect(merge).toHaveBeenCalledOnce();
  hook.unmount();
});

it('shows a partial cleanup warning and clears it on successful retry', async () => {
  vi.mocked(runDiscogsSync).mockResolvedValueOnce({ ...ok, reconciliationPending: true }).mockResolvedValueOnce(ok);
  const hook = renderHook(() => useDiscogsSync(props('a')));
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current.error).toContain('Tap Re-sync to retry');
  expect(merge).toHaveBeenCalledOnce();
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current.error).toBeNull();
  hook.unmount();
});

it('keeps saved tracks and clears the sync time warning after retry', async () => {
  vi.mocked(runDiscogsSync).mockResolvedValueOnce({ ...ok, timestampPending: true }).mockResolvedValueOnce(ok);
  const hook = renderHook(() => useDiscogsSync(props('a')));
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current.error).toBe('Could not confirm the sync time. Tap Re-sync to retry.');
  expect(merge).toHaveBeenCalledOnce();
  await act(async () => hook.result.current.syncNow());
  expect(hook.result.current.error).toBeNull();
  hook.unmount();
});
