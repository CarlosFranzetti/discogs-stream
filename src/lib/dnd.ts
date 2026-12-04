/**
 * Drag-and-drop of tracks between desktop panes (library → playlist, library
 * → deck). The payload is a track id; the receiver resolves it against the
 * library, so a drag never carries a stale copy of the track.
 */
export const TRACK_MIME = 'application/x-discogs-track';

export function setTrackDragData(e: { dataTransfer: DataTransfer | null }, trackId: string) {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData(TRACK_MIME, trackId);
  e.dataTransfer.setData('text/plain', trackId);
  e.dataTransfer.effectAllowed = 'copy';
}

export function hasTrackDragData(e: { dataTransfer: DataTransfer | null }): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(TRACK_MIME);
}

export function getTrackDragData(e: { dataTransfer: DataTransfer | null }): string | null {
  return e.dataTransfer?.getData(TRACK_MIME) || null;
}
