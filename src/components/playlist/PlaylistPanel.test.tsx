import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types/track';
import { PlaylistPanel } from './PlaylistPanel';

function track(id: string, source: Track['source']): Track {
  return {
    id, title: `Title ${id}`, artist: 'Artist', album: 'Album', year: 1994, genre: 'Techno', label: 'Tresor',
    duration: 300, coverUrl: '', youtubeId: 'x', source,
  };
}

const library = [track('c1', 'collection'), track('c2', 'collection'), track('w1', 'wantlist')];

function setup(overrides: Partial<React.ComponentProps<typeof PlaylistPanel>> = {}) {
  const onSetSources = vi.fn();
  render(
    <PlaylistPanel
      variant="docked"
      playlist={library}
      libraryTracks={library}
      currentIndex={0}
      onSelectTrack={() => {}}
      isDiscogsAuthenticated={false}
      onDisconnectDiscogs={() => {}}
      isUserLoggedIn={false}
      onSignOut={() => {}}
      activeSources={['collection', 'wantlist']}
      availableSources={['collection', 'wantlist']}
      onSetSources={onSetSources}
      {...overrides}
    />,
  );
  return { onSetSources };
}

describe('PlaylistPanel — source switch', () => {
  it('shows All / Collection / Wantlist with library counts, All selected', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Show tracks from' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['All3', '◎ Collection2', '♡ Wantlist1']);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('picks one source in a single call', () => {
    const { onSetSources } = setup();
    fireEvent.click(screen.getByRole('button', { name: /Wantlist/ }));
    expect(onSetSources).toHaveBeenCalledWith(['wantlist']);
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    expect(onSetSources).toHaveBeenLastCalledWith(['collection', 'wantlist']);
  });

  it('marks the single active source and keeps the other one visible', () => {
    setup({ activeSources: ['wantlist'], playlist: [library[2]] });
    expect(screen.getByRole('button', { name: /Wantlist/ })).toHaveAttribute('aria-pressed', 'true');
    // Counts come from the library, so a switched-off source still shows its size.
    expect(screen.getByRole('button', { name: /Collection/ })).toHaveTextContent('2');
  });

  it('falls back to the toggle when no setter is given, switching on before off', () => {
    const onToggleSource = vi.fn();
    setup({ onSetSources: undefined, onToggleSource, activeSources: ['collection'], playlist: library.slice(0, 2) });
    fireEvent.click(screen.getByRole('button', { name: /Wantlist/ }));
    expect(onToggleSource.mock.calls).toEqual([['wantlist'], ['collection']]);
  });

  it('is hidden when the library has one source', () => {
    setup({ availableSources: ['collection'] });
    expect(screen.queryByRole('group', { name: 'Show tracks from' })).toBeNull();
  });

  it('is hidden while a playlist is playing', () => {
    setup({
      userPlaylists: [{ id: 'pl-1', name: 'Set', trackIds: ['c1'], createdAt: '', updatedAt: '' }],
      activePlaylistId: 'pl-1',
    });
    expect(screen.queryByRole('group', { name: 'Show tracks from' })).toBeNull();
  });
});

describe('PlaylistPanel — docked view', () => {
  it('starts on the requested tab and reports the open playlist', () => {
    const onOpenPlaylistChange = vi.fn();
    setup({
      initialTab: 'playlists',
      userPlaylists: [{ id: 'pl-1', name: 'Set opener', trackIds: ['c1', 'w1'], createdAt: '', updatedAt: '' }],
      onOpenPlaylistChange,
    });
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Playlists');
    // The row has two buttons: play ("Play Set opener in order") and open.
    fireEvent.click(screen.getByRole('button', { name: /^Set opener/ }));
    expect(onOpenPlaylistChange).toHaveBeenLastCalledWith('pl-1');
    expect(screen.getByText(/set length 10:00/)).toBeInTheDocument();
  });
});

describe('PlaylistPanel — playlists data safety', () => {
  const pl = (trackIds: string[]) => ({ id: 'pl-1', name: 'Set', trackIds, createdAt: '', updatedAt: '' });

  it('shows a notice in the Playlists tab when playlists could not be saved', () => {
    setup({ initialTab: 'playlists', userPlaylists: [pl(['c1'])], playlistsStorageError: true });
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved on this device/);
  });

  it('shows no notice when storage is fine', () => {
    setup({ initialTab: 'playlists', userPlaylists: [pl(['c1'])] });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says how many tracks are missing and removes them with an Undo that keeps other edits', () => {
    const lib = [...library, track('c3', 'collection')];
    const onSet = vi.fn();
    let setIds: (ids: string[]) => void = () => {};
    function Harness() {
      const [ids, set] = useState(['c1', 'gone-1', 'w1', 'gone-2']);
      setIds = set;
      return (
        <PlaylistPanel
          variant="docked" initialTab="playlists" playlist={lib} libraryTracks={lib} currentIndex={0}
          onSelectTrack={() => {}} isDiscogsAuthenticated={false} onDisconnectDiscogs={() => {}}
          isUserLoggedIn={false} onSignOut={() => {}}
          userPlaylists={[pl(ids)]}
          onSetPlaylistTracks={(id, next) => { onSet(id, next); set(next); }}
        />
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /^Set/ }));
    expect(screen.getByText(/2 tracks are not in the library right now/)).toBeInTheDocument();
    expect(screen.queryByText(/will reappear/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove missing' }));
    expect(onSet).toHaveBeenLastCalledWith('pl-1', ['c1', 'w1']);
    expect(screen.getByRole('status')).toHaveTextContent('Removed 2 missing tracks');
    // another pane added a track meanwhile; Undo must keep it
    act(() => setIds(['c1', 'w1', 'c3']));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onSet).toHaveBeenLastCalledWith('pl-1', ['c1', 'gone-1', 'w1', 'gone-2', 'c3']);
  });
});
