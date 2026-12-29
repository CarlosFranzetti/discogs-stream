import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types/track';
import { usePlayer } from './usePlayer';

function track(id: string, artist = `Artist ${id}`): Track {
  return {
    id, title: `Title ${id}`, artist, album: 'Album', year: 1990, genre: 'Techno', label: 'Label',
    duration: 240, coverUrl: '', youtubeId: `yt-${id}`, source: 'collection',
  };
}

// Library in an order that the artist sort would change (z, y, x … → a, b, c).
const library = ['z', 'y', 'x', 'w', 'v', 'u'].map((id) => track(id));
const byId = new Map(library.map((t) => [t.id, t]));
const pick = (...ids: string[]) => ids.map((id) => byId.get(id)!);
const ids = (tracks: Track[]) => tracks.map((t) => t.id);

interface Props { tracks: Track[]; key: string | null }

function setup(initial: Props = { tracks: library, key: null }) {
  return renderHook(
    ({ tracks, key }: Props) => usePlayer(tracks, undefined, { orderedContextKey: key }),
    { initialProps: initial },
  );
}

describe('usePlayer — ordered context (user playlists)', () => {
  it('plays a playlist in its own order, from the top, with shuffle off', () => {
    const hook = setup();
    expect(hook.result.current.isShuffle).toBe(true);

    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });

    expect(ids(hook.result.current.playlist)).toEqual(['w', 'z', 'u']);
    expect(hook.result.current.currentIndex).toBe(0);
    expect(hook.result.current.currentTrack.id).toBe('w');
    expect(hook.result.current.isShuffle).toBe(false);
  });

  it('starts on a requested track and autoplays', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-1', { startTrackId: 'u' }));
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });

    expect(ids(hook.result.current.playlist)).toEqual(['w', 'z', 'u']);
    expect(hook.result.current.currentTrack.id).toBe('u');
    expect(hook.result.current.isPlaying).toBe(true);
  });

  it('can start shuffled', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-1', { shuffle: true }));
    hook.rerender({ tracks: pick('w', 'z', 'u', 'x', 'y'), key: 'pl-1' });

    expect(hook.result.current.isShuffle).toBe(true);
    expect(ids(hook.result.current.playlist).sort()).toEqual(['u', 'w', 'x', 'y', 'z']);
    expect(hook.result.current.currentIndex).toBe(0);
  });

  it('ignores a start request queued for a different playlist', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-other', { startTrackId: 'u' }));
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });
    expect(hook.result.current.currentTrack.id).toBe('w');
  });

  it('keeps the playing track when the playlist is reordered', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-1', { startTrackId: 'z' }));
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });
    expect(hook.result.current.currentTrack.id).toBe('z');

    hook.rerender({ tracks: pick('u', 'w', 'z'), key: 'pl-1' });

    expect(ids(hook.result.current.playlist)).toEqual(['u', 'w', 'z']);
    expect(hook.result.current.currentTrack.id).toBe('z');
    expect(hook.result.current.currentIndex).toBe(2);
  });

  it('slides the next track in when the playing track is removed', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-1', { startTrackId: 'z' }));
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });

    hook.rerender({ tracks: pick('w', 'u'), key: 'pl-1' });

    expect(hook.result.current.currentTrack.id).toBe('u');
  });

  it('picks up tracks added to the playlist, at their position', () => {
    const hook = setup();
    hook.rerender({ tracks: pick('w', 'z'), key: 'pl-1' });
    hook.rerender({ tracks: pick('w', 'x', 'z'), key: 'pl-1' });
    expect(ids(hook.result.current.playlist)).toEqual(['w', 'x', 'z']);
    expect(hook.result.current.currentTrack.id).toBe('w');
  });

  it('toggling shuffle off inside a playlist restores the playlist order, not the artist sort', () => {
    const hook = setup();
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });
    act(() => hook.result.current.toggleShuffle());
    expect(hook.result.current.isShuffle).toBe(true);
    act(() => hook.result.current.toggleShuffle());
    expect(hook.result.current.isShuffle).toBe(false);
    expect(ids(hook.result.current.playlist)).toEqual(['w', 'z', 'u']);
  });

  it('playFromContext restarts in order from a named track', () => {
    const hook = setup();
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });
    act(() => hook.result.current.toggleShuffle());
    act(() => hook.result.current.playFromContext({ startTrackId: 'u' }));
    expect(hook.result.current.isShuffle).toBe(false);
    expect(ids(hook.result.current.playlist)).toEqual(['w', 'z', 'u']);
    expect(hook.result.current.currentTrack.id).toBe('u');
  });

  it('leaving a playlist restores the earlier shuffle setting and keeps the track', () => {
    const hook = setup();
    act(() => hook.result.current.requestContextStart('pl-1', { startTrackId: 'u' }));
    hook.rerender({ tracks: pick('w', 'z', 'u'), key: 'pl-1' });
    expect(hook.result.current.isShuffle).toBe(false);

    hook.rerender({ tracks: library, key: null });

    expect(hook.result.current.isShuffle).toBe(true);
    expect(hook.result.current.playlist).toHaveLength(library.length);
    expect(hook.result.current.currentTrack.id).toBe('u');
  });
});

describe('usePlayer — library', () => {
  it('keeps the playing track when shuffle is switched off (artist sort)', () => {
    const hook = setup();
    const playing = hook.result.current.currentTrack.id;
    act(() => hook.result.current.toggleShuffle());
    expect(ids(hook.result.current.playlist)).toEqual(['u', 'v', 'w', 'x', 'y', 'z']);
    expect(hook.result.current.currentTrack.id).toBe(playing);
  });

  it('lands on the true next track after remove + skip (dislike)', () => {
    const hook = setup();
    act(() => hook.result.current.toggleShuffle()); // u v w x y z
    act(() => hook.result.current.selectTrack(1)); // v
    act(() => {
      hook.result.current.removeFromPlaylist('v');
      hook.result.current.skipNext();
    });
    expect(hook.result.current.currentTrack.id).toBe('w');
  });
});

describe('usePlayer — the playing track survives library changes', () => {
  const expanded = (id: string) => [track(`${id}-1`), track(`${id}-2`)];

  it('keeps a playing track whose id the library replaced (release expanded into tracks)', () => {
    const hook = setup();
    const playing = hook.result.current.currentTrack.id;
    act(() => hook.result.current.play());

    const next = [...library.filter((t) => t.id !== playing), ...expanded(playing)];
    hook.rerender({ tracks: next, key: null });

    expect(hook.result.current.currentTrack.id).toBe(playing);
    expect(ids(hook.result.current.playlist)).toContain(`${playing}-1`);
    expect(new Set(ids(hook.result.current.playlist)).size).toBe(hook.result.current.playlist.length);
  });

  it('drops the kept track once playback has moved on', () => {
    const hook = setup();
    const playing = hook.result.current.currentTrack.id;
    act(() => hook.result.current.play());
    const next = [...library.filter((t) => t.id !== playing), ...expanded(playing)];
    hook.rerender({ tracks: next, key: null });

    act(() => hook.result.current.skipNext());
    const nowPlaying = hook.result.current.currentTrack.id;
    // Any later library update (here: one more track) clears the leftover.
    hook.rerender({ tracks: [...next, track('new')], key: null });

    expect(ids(hook.result.current.playlist)).not.toContain(playing);
    expect(hook.result.current.currentTrack.id).toBe(nowPlaying);
  });

  it('keeps the playing track with shuffle off as well', () => {
    const hook = setup();
    act(() => hook.result.current.toggleShuffle());
    const playing = hook.result.current.currentTrack.id;
    act(() => hook.result.current.play());

    hook.rerender({ tracks: [...library.filter((t) => t.id !== playing), ...expanded(playing)], key: null });

    expect(hook.result.current.currentTrack.id).toBe(playing);
  });

  it('keeps a track that is paused part-way through', () => {
    const hook = setup();
    const current = hook.result.current.currentTrack.id;
    act(() => hook.result.current.setCurrentTime(42));

    hook.rerender({ tracks: library.filter((t) => t.id !== current), key: null });

    expect(hook.result.current.currentTrack.id).toBe(current);
  });

  it('lets the next track slide in when nothing is playing', () => {
    const hook = setup();
    const current = hook.result.current.currentTrack.id;
    const after = hook.result.current.playlist[1].id;

    hook.rerender({ tracks: library.filter((t) => t.id !== current), key: null });

    expect(ids(hook.result.current.playlist)).not.toContain(current);
    expect(hook.result.current.currentTrack.id).toBe(after);
  });

  it('does not keep a playing track that was disliked', () => {
    const hook = renderHook(
      ({ tracks, disliked }: { tracks: Track[]; disliked: Track[] }) => usePlayer(tracks, disliked),
      { initialProps: { tracks: library, disliked: [] as Track[] } },
    );
    const playing = hook.result.current.currentTrack;
    act(() => hook.result.current.play());

    hook.rerender({ tracks: library, disliked: [playing] });

    expect(ids(hook.result.current.playlist)).not.toContain(playing.id);
  });
});

describe('usePlayer — seeking', () => {
  afterEach(() => vi.useRealTimers());

  function fakePlayer(position = 0) {
    const player = {
      position,
      seekTo: vi.fn((t: number) => { player.pending = t; }),
      pending: null as number | null,
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      // Like the iframe, keeps reporting the old position until told otherwise.
      getCurrentTime: () => player.position,
      getDuration: () => 0,
    };
    return player;
  }

  function attach(hook: ReturnType<typeof setup>, player: ReturnType<typeof fakePlayer>) {
    (hook.result.current.playerRef as { current: unknown }).current = player;
  }

  it('mounts an ordered playlist at its first row and restores library shuffle on exit', () => {
    const hook = setup({ tracks: pick('w', 'z', 'u'), key: 'set' });
    expect(ids(hook.result.current.playlist)).toEqual(['w', 'z', 'u']);
    expect(hook.result.current.currentTrack.id).toBe('w');
    expect(hook.result.current.isShuffle).toBe(false);
    hook.rerender({ tracks: library, key: null });
    expect(hook.result.current.isShuffle).toBe(true);
  });

  it.each(['select', 'next', 'previous', 'next release', 'previous release', 'restart'])(
    'pause during %s cancels delayed playback before Decks takes over', action => {
      vi.useFakeTimers();
      const tracks = library.map((row, i) => ({ ...row, discogsReleaseId: i + 1 }));
      const hook = setup({ tracks, key: 'set' });
      const player = fakePlayer();
      attach(hook, player);
      act(() => hook.result.current.setCurrentIndex(2));
      const api = hook.result.current;
      act(() => {
        if (action === 'select') api.selectTrack(1);
        if (action === 'next') api.skipNext();
        if (action === 'previous') api.skipPrev();
        if (action === 'next release') api.skipNextRelease();
        if (action === 'previous release') api.skipPrevRelease();
        if (action === 'restart') api.playFromContext();
      });
      expect(hook.result.current.currentIndex).not.toBe(2);
      act(() => hook.result.current.pause());
      act(() => { vi.advanceTimersByTime(300); });
      expect(player.playVideo).not.toHaveBeenCalled();
      expect(hook.result.current.isPlaying).toBe(false);
    },
  );

  it('starts only the last selection and drops a queued start on unmount', () => {
    vi.useFakeTimers();
    const hook = setup({ tracks: library, key: 'set' });
    const player = fakePlayer();
    attach(hook, player);
    act(() => hook.result.current.selectTrack(1));
    act(() => { vi.advanceTimersByTime(60); });
    act(() => hook.result.current.selectTrack(3));
    act(() => { vi.advanceTimersByTime(50); });
    expect(player.playVideo).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(60); });
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(hook.result.current.currentTrack.id).toBe('w');
    act(() => hook.result.current.skipNext());
    hook.unmount();
    act(() => { vi.advanceTimersByTime(300); });
    expect(player.playVideo).toHaveBeenCalledTimes(1);
  });

  it('a seek while paused stays paused', () => {
    vi.useFakeTimers();
    const hook = setup();
    const player = fakePlayer();
    attach(hook, player);

    act(() => hook.result.current.seekTo(42));
    act(() => { vi.advanceTimersByTime(500); });

    expect(player.seekTo).toHaveBeenCalledWith(42, true);
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(hook.result.current.isPlaying).toBe(false);
  });

  it('a seek while playing asks for playback again, once, for the latest seek', () => {
    vi.useFakeTimers();
    const hook = setup();
    const player = fakePlayer();
    attach(hook, player);
    act(() => hook.result.current.play());
    player.playVideo.mockClear();

    act(() => {
      hook.result.current.seekTo(10);
      hook.result.current.seekTo(20);
      hook.result.current.seekTo(30);
    });
    act(() => { vi.advanceTimersByTime(500); });

    expect(player.playVideo).toHaveBeenCalledTimes(1);
    expect(hook.result.current.isPlaying).toBe(true);
  });

  it('a pause right after a seek stays paused', () => {
    vi.useFakeTimers();
    const hook = setup();
    const player = fakePlayer();
    attach(hook, player);
    act(() => hook.result.current.play());
    player.playVideo.mockClear();

    act(() => hook.result.current.seekTo(30));
    act(() => { vi.advanceTimersByTime(50); });
    act(() => hook.result.current.pause());
    act(() => { vi.advanceTimersByTime(500); });

    expect(player.playVideo).not.toHaveBeenCalled();
    expect(hook.result.current.isPlaying).toBe(false);
  });

  it('repeated forward steps add up even while the player still reports the old position', () => {
    vi.useFakeTimers();
    const hook = setup();
    const player = fakePlayer(100);
    attach(hook, player);

    act(() => hook.result.current.skipForward(1));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => hook.result.current.skipForward(1));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => hook.result.current.skipForward(1));

    expect(player.seekTo.mock.calls.map((c) => c[0])).toEqual([101, 102, 103]);
  });

  it('a forward step is not clamped to a track length shorter than the video', () => {
    const hook = setup();
    // Track metadata says 240s; the player is at 300s of a longer video whose
    // real length (reported by the player) is not known to the hook yet.
    const player = fakePlayer(300);
    player.getDuration = () => 0;
    attach(hook, player);

    act(() => hook.result.current.skipForward(5));

    // Clamping to the library's 240s would be a jump backwards.
    expect(player.seekTo.mock.calls[0][0]).toBe(305);
  });

  it('transport callbacks keep one identity while the library grows', () => {
    const hook = setup();
    const before = { next: hook.result.current.skipNext, prev: hook.result.current.skipPrev, select: hook.result.current.selectTrack };
    hook.rerender({ tracks: [...library, track('extra')], key: null });
    expect(hook.result.current.skipNext).toBe(before.next);
    expect(hook.result.current.skipPrev).toBe(before.prev);
    expect(hook.result.current.selectTrack).toBe(before.select);
  });

  it('skipNext uses the current queue length, not the one from when it was created', () => {
    const hook = setup({ tracks: pick('z', 'y'), key: null });
    const skipNext = hook.result.current.skipNext;
    hook.rerender({ tracks: library, key: null });
    const order = ids(hook.result.current.playlist);
    const start = hook.result.current.currentIndex;

    act(() => { skipNext(); skipNext(); });

    expect(hook.result.current.currentTrack.id).toBe(order[(start + 2) % order.length]);
    expect(order.length).toBe(6);
  });
});

describe('sortSequential', () => {
  it('orders exactly as the per-call localeCompare version did', async () => {
    const { sortSequential } = await import('./usePlayer');
    const reference = (tracks: Track[]) =>
      [...tracks].sort((a, b) => {
        const artistCmp = a.artist.localeCompare(b.artist);
        if (artistCmp !== 0) return artistCmp;
        const albumCmp = (a.album || '').localeCompare(b.album || '');
        if (albumCmp !== 0) return albumCmp;
        const yearCmp = (a.year || 0) - (b.year || 0);
        if (yearCmp !== 0) return yearCmp;
        const posA = a.discogsTrackPosition || '';
        const posB = b.discogsTrackPosition || '';
        if (posA && posB) return posA.localeCompare(posB, undefined, { numeric: true });
        return a.title.localeCompare(b.title);
      });
    const artists = ['Ålborg', 'aphex twin', 'Aphex Twin', 'Zed', 'élan', 'Model 500', 'model 500', '808 State', '2 Unlimited', 'Drexciya'];
    const positions = ['A1', 'A2', 'A10', 'B1', '1', '2', '10', '', 'AA', '1-01'];
    let seed = 7;
    const rand = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const sample: Track[] = Array.from({ length: 400 }, (_, i) => ({
      ...track(`s${i}`, artists[rand(artists.length)]),
      album: ['Selected', 'selected', 'Ambient 2', 'Ambient 10', ''][rand(5)],
      year: [0, 1988, 1992, 1992, 2001][rand(5)],
      discogsTrackPosition: positions[rand(positions.length)] || undefined,
      title: `Title ${rand(50)}`,
    }));
    expect(ids(sortSequential(sample))).toEqual(ids(reference(sample)));
  });
});

describe('usePlayer — time reporting', () => {
  afterEach(() => vi.useRealTimers());

  it('ignores a player that cannot report a position yet', () => {
    vi.useFakeTimers();
    const hook = setup();
    (hook.result.current.playerRef as { current: unknown }).current = {
      getCurrentTime: () => undefined,
      getDuration: () => undefined,
      playVideo: () => {},
    };
    act(() => hook.result.current.play());
    act(() => { vi.advanceTimersByTime(350); });
    expect(hook.result.current.currentTime).toBe(0);
  });
});
