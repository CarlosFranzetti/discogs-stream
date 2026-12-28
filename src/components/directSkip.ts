import type { DirectAudioPlayerRef } from './DirectAudioPlayer';

// Direct audio has its own clock. Never fall through to an idle iframe.
export function skipDirect(
  player: Pick<DirectAudioPlayerRef, 'getCurrentTime' | 'getDuration' | 'seekTo'> | null,
  delta: number,
  setTime: (time: number) => void,
) {
  if (!player || !Number.isFinite(delta)) return;
  const position = player.getCurrentTime();
  const duration = player.getDuration();
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return;
  const target = Math.max(0, Math.min(position + delta, duration));
  player.seekTo(target);
  setTime(target);
}
