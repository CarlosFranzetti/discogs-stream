export const bands = ['High', 'Mid', 'Low'] as const;
export type Band = typeof bands[number];
export type Equalizer = Record<Band, number>;
export const flat: Equalizer = { High: 0, Mid: 0, Low: 0 };
export interface Routing {
  eq: Equalizer;
  split: boolean;
  monitor: number;
}
export const normal: Routing = { eq: flat, split: false, monitor: 0 };

// Use explicit mono downmixes, so neither ear silently drops one side of a stereo record.
export function channelGraph(context: BaseAudioContext, source: AudioNode) {
  function filter(type: BiquadFilterType, frequency: number) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    return node;
  }
  const Low = filter('lowshelf', 250);
  const Mid = filter('peaking', 1200);
  Mid.Q.value = 0.8;
  const High = filter('highshelf', 5000);
  const filters = { Low, Mid, High };
  source.connect(Low).connect(Mid).connect(High);
  const stereo = context.createGain();
  const left = context.createGain();
  const right = context.createGain();
  const merger = context.createChannelMerger(2);
  for (const path of [stereo, left, right]) {
    path.gain.value = 0;
    High.connect(path);
  }
  for (const mono of [left, right]) {
    mono.channelCount = 1;
    mono.channelCountMode = 'explicit';
    mono.channelInterpretation = 'speakers';
  }
  stereo.connect(context.destination);
  left.connect(merger, 0, 0);
  right.connect(merger, 0, 1);
  merger.connect(context.destination);

  let initial = true;
  function smooth(param: AudioParam, value: number) {
    if (initial) param.value = value;
    else if (context.state !== 'running') {
      // The audio clock is frozen. A fade here would replay the old mix on resume.
      const now = context.currentTime;
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
    } else param.setTargetAtTime(value, context.currentTime, 0.006);
  }
  return (volume: number, { eq, split, monitor }: Routing) => {
    for (const band of bands) smooth(filters[band].gain, eq[band]);
    smooth(stereo.gain, split ? 0 : volume);
    smooth(left.gain, split ? volume : 0);
    // Post-EQ, before channel volume, crossfader and master.
    smooth(right.gain, split ? monitor : 0);
    initial = false;
  };
}

export function connectFile(player: HTMLAudioElement, onInterrupted?: () => void, onOutputChange?: () => void) {
  const context = new AudioContext();
  try {
    // A stereo-capable destination can still be configured to sum both buses to mono.
    const stereoAvailable = () =>
      context.destination.maxChannelCount >= 2 && context.destination.channelCount >= 2;
    if (!stereoAvailable()) throw Error('Stereo output unavailable');
    const set = channelGraph(context, context.createMediaElementSource(player));
    if (onOutputChange) context.addEventListener('sinkchange', onOutputChange);
    // New contexts may start suspended until the first user gesture.
    let wasRunning = context.state === 'running';
    context.onstatechange = () => {
      const running = context.state === 'running';
      if (wasRunning && !running) onInterrupted?.();
      wasRunning = running;
    };
    return {
      set,
      stereoAvailable,
      running: () => context.state === 'running',
      resume: async () => {
        await context.resume();
        if (context.state === 'running') wasRunning = true;
        else onInterrupted?.();
      },
      close: () => {
        if (onOutputChange) context.removeEventListener('sinkchange', onOutputChange);
        context.onstatechange = null;
        if (context.state !== 'closed') void context.close();
      },
    };
  } catch (error) {
    void context.close();
    throw error;
  }
}
