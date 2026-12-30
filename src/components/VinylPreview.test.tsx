import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Track } from '@/types/track';
import { MobileAlbumCover } from './MobileAlbumCover';
import { DecksView } from './decks/DecksView';

vi.mock('@/hooks/useSettings', () => ({ useSettings: () => ({ settings: {} }) }));
const track = { id: 'sample', title: 'Sample', artist: 'Test', album: 'Test', coverUrl: '/first.jpg', youtubeId: 'sample' } as Track;

it('keeps a spinning record and restores the label after a broken image', () => {
  const props = { track, isPlaying: true, onClick: vi.fn() };
  const view = render(<MobileAlbumCover {...props} />);
  const label = view.getByRole('img');
  expect(label.closest('.animate-spin-slow')).toBeTruthy();
  fireEvent.error(label);
  view.rerender(<MobileAlbumCover {...props} track={{ ...track, coverUrl: '/second.jpg' }} />);
  expect(view.getByRole('img').getAttribute('src')).toBe('/second.jpg');
  expect(view.container.querySelector('video, iframe')).toBeNull();
  view.unmount();
});

it('keeps library video out of both file decks', () => {
  const resolve = vi.fn(async () => null);
  const view = render(<DecksView filesOnly library={[track]} resolveVideoId={resolve}
    renderLibrary={api => <button onClick={() => { api.load('A', track); api.load('B', track); }}>Try both</button>} />);
  fireEvent.click(view.getByText('Try both'));
  expect(resolve).not.toHaveBeenCalled();
  expect(view.container.querySelector('video, iframe')).toBeNull();
  expect(view.getAllByText(/Use File or drop local audio/)).toHaveLength(2);
  view.unmount();
});
