import { createContext } from 'react';

// Only players inside VideoViewport participate. Other clients (including
// the extension panel) keep their existing transport behavior.
export const VideoVisibility = createContext<boolean | null>(null);
const visibility = new WeakMap<YT.Player, boolean>();
const pending = new WeakSet<YT.Player>();

export function setVideoVisibility(player: YT.Player, visible: boolean | null) {
  if (visible !== null) visibility.set(player, visible);
}

export function canStartVideo(player: YT.Player) {
  return !visibility.has(player) || (visibility.get(player) && !document.hidden);
}

export function requestVideoPlay(player: YT.Player | null) {
  if (!player || typeof player.playVideo !== 'function') return;
  if (!canStartVideo(player)) {
    pending.add(player);
    return;
  }
  pending.delete(player);
  player.playVideo();
}

export function reconcileVideoPlay(player: YT.Player, playing: boolean) {
  if (!playing) pending.delete(player);
  else if (pending.has(player)) requestVideoPlay(player);
}
