import { afterEach, expect, it, vi } from 'vitest';
import { connectFile } from './channelGraph';

afterEach(() => vi.unstubAllGlobals());

it.each([[2, 1], [1, 2], [1, 1], [8, 1]])(
  'rejects output with capacity %i and active channels %i before attaching the file',
  (maxChannelCount, channelCount) => {
    const close = vi.fn();
    const attach = vi.fn();
    vi.stubGlobal('AudioContext', class {
      destination = { maxChannelCount, channelCount };
      close = close;
      createMediaElementSource = attach;
    });
    expect(() => connectFile(new Audio())).toThrow('Stereo output unavailable');
    expect(attach).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  },
);
