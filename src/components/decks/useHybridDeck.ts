import { useEffect, useMemo, useRef, useState } from 'react';
import { connectFile, normal, type Routing } from './channelGraph';
import { cuePressAction } from './deckLogic';
import { useDeck, type DeckApi, type DeckState } from './useDeck';

export interface HybridApi extends DeckApi {
  route: (settings: Routing) => void;
  loadFile: (file: File) => void;
  setPitch: (percent: number) => void;
}

export interface FileDeck extends DeckState {
  switching?: boolean;
  processed: boolean;
  pitch: number;
  pitchFollowsSpeed: boolean;
}

// Allow rounding drift while keeping a single 20 ms manual nudge cueable.
const LOCAL_CUE_TOLERANCE_SECONDS = 0.005;
const REPLACEMENT_TIMEOUT_MS = 20_000;
const speedWarning = 'Browser could not apply that speed.';
const pitchPercent = (rate: number) => Math.round((rate - 1) * 1000) / 10;

function enableVinylPitch(player: HTMLAudioElement) {
  try {
    // Assignment to an unsupported property would only create a JS field.
    if (typeof player.preservesPitch !== 'boolean') return false;
    player.preservesPitch = false;
    return player.preservesPitch === false;
  } catch {
    return false;
  }
}

/** Each deck owns one local transport. Files never enter the library or sync. */
export function useHybridDeck(options: Parameters<typeof useDeck>[0]): [FileDeck | DeckState, HybridApi] {
  const [stream, remote, replacement] = useDeck(options);
  const [local, setLocal] = useState<FileDeck | null>(null);
  const current = useRef<FileDeck | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const graph = useRef<ReturnType<typeof connectFile> | null>(null);
  const routing = useRef<Routing>(normal);
  const pending = useRef<{ player: HTMLAudioElement; timer: ReturnType<typeof setTimeout> } | null>(null);
  const switchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const volume = useRef(1);
  const preview = useRef(false);
  const attempt = useRef(0);

  const controls = useMemo(() => {
    function update(patch: Partial<FileDeck>) {
      if (!current.current) return;
      current.current = { ...current.current, ...patch };
      setLocal(current.current);
    }
    function splitUnavailable() {
      return routing.current.split && !graph.current?.stereoAvailable();
    }
    function blockUnsafeStart() {
      if (!splitUnavailable()) return false;
      // Output configuration may have changed since this file was loaded.
      if (graph.current) update({ error: 'Restore stereo output or turn off Split Cue.' });
      return true;
    }
    function checkLiveOutput() {
      const state = current.current;
      if (state?.status !== 'playing' || !graph.current || !splitUnavailable()) return;
      const returnToCue = preview.current;
      pause();
      if (returnToCue) seek(state.cue);
      update({ error: 'Restore stereo output or turn off Split Cue.' });
    }
    function applyMix() {
      checkLiveOutput();
      if (graph.current) graph.current.set(volume.current, routing.current);
      else if (audio.current) {
        audio.current.volume = routing.current.split ? 0 : volume.current;
      }
    }
    function clearSwitch() {
      if (switchTimer.current === null) return false;
      clearTimeout(switchTimer.current);
      switchTimer.current = null;
      return true;
    }
    function abandonSwitch(error: string | null = null) {
      if (!clearSwitch()) return;
      remote.eject();
      update({ switching: false, error });
    }
    function takePending() {
      const entry = pending.current;
      if (!entry) return;
      pending.current = null;
      clearTimeout(entry.timer);
      return entry.player;
    }
    function cancelPending() {
      const candidate = takePending();
      if (!candidate) return;
      candidate.oncanplay = candidate.onerror = null;
      URL.revokeObjectURL(candidate.src);
      candidate.removeAttribute('src');
      candidate.load();
    }
    function dispose() {
      clearSwitch();
      cancelPending();
      const player = audio.current;
      attempt.current++;
      preview.current = false;
      current.current = null;
      audio.current = null;
      if (!player) return;
      player.pause();
      graph.current?.close();
      graph.current = null;
      URL.revokeObjectURL(player.src);
      player.removeAttribute('src');
      player.load();
    }
    function canLoad() {
      if (!current.current) return remote.canLoad();
      // Native playback can resume before the queued play event reaches React.
      const p = audio.current;
      return current.current.status !== 'playing' && !(p && !p.paused && !p.ended && !p.error);
    }
    function loadFile(file: File) {
      if (!canLoad()) return;
      abandonSwitch();
      cancelPending();
      const player = new Audio();
      const keepOriginal = current.current
        ? current.current.duration > 0 && current.current.status !== 'error'
        : replacement.hasTrack();
      if (!keepOriginal) {
        install(file, player, false);
        return;
      }
      // Do not eject either source until the candidate is playable.
      function rejectCandidate(error: string) {
        cancelPending();
        if (current.current) update({ error });
        else replacement.report(error);
      }
      const timer = setTimeout(() => {
        if (pending.current?.player !== player) return;
        rejectCandidate('File timed out. Original track kept.');
      }, REPLACEMENT_TIMEOUT_MS);
      pending.current = { player, timer };
      update({ error: null });
      player.preload = 'auto';
      player.onerror = () => {
        if (pending.current?.player !== player) return;
        rejectCandidate('Invalid audio. Original track kept.');
      };
      player.oncanplay = () => {
        if (pending.current?.player !== player) return;
        if (!canLoad()) { cancelPending(); return; }
        if (!Number.isFinite(player.duration) || player.duration <= 0) {
          rejectCandidate('Invalid duration. Original track kept.');
          return;
        }
        install(file, player, true);
      };
      player.src = URL.createObjectURL(file);
    }
    function install(file: File, player: HTMLAudioElement, ready: boolean) {
      let nextGraph: ReturnType<typeof connectFile> | null = null;
      try {
        nextGraph = connectFile(player, () => {
          const state = current.current;
          if (audio.current !== player || state?.status !== 'playing' || player.ended || player.error) return;
          const returnToCue = preview.current;
          pause();
          if (returnToCue) seek(state.cue);
          update({ error: 'Audio interrupted. Press Play to resume.' });
        }, checkLiveOutput);
      } catch {
        if (ready && graph.current) {
          cancelPending();
          update({ error: 'Mixer unavailable. Original track kept.' });
          return;
        }
      }
      takePending();
      player.oncanplay = null;
      remote.eject();
      dispose();
      audio.current = player;
      graph.current = nextGraph;
      applyMix();
      const pitchFollowsSpeed = enableVinylPitch(player);
      player.preload = 'auto';
      current.current = {
        track: {
          id: 'local:' + file.name, title: file.name, artist: 'Local audio', album: '',
          genre: '', year: 0, label: '', duration: 0, coverUrl: '', youtubeId: '', source: 'collection',
        },
        status: ready ? 'ready' : 'loading', duration: ready ? player.duration : 0, videoId: null, time: 0, cue: 0,
        processed: !!graph.current, pitchFollowsSpeed, pitch: 0, error: null, retryable: false,
      };
      setLocal(current.current);
      player.onloadedmetadata = () => {
        if (audio.current !== player || current.current?.status !== 'loading') return;
        if (!Number.isFinite(player.duration) || player.duration <= 0) {
          update({ status: 'error', error: 'Choose a seekable audio file.' });
          return;
        }
        update({ duration: player.duration, status: 'ready' });
      };
      player.ondurationchange = () => {
        const state = current.current;
        if (audio.current !== player || !state?.duration || state.status === 'error') return;
        const duration = player.duration;
        if (!Number.isFinite(duration) || duration <= 0 || duration === state.duration) return;
        // A revised estimate can put the old cue outside playable audio.
        update({
          duration,
          time: Math.min(player.currentTime, duration),
          cue: state.cue < duration ? state.cue : 0,
        });
      };
      player.onratechange = () => {
        // Read the current value when the queued event arrives, including native changes.
        const state = current.current;
        if (audio.current !== player || !state || !Number.isFinite(player.playbackRate)) return;
        const pitch = pitchPercent(player.playbackRate);
        if (pitch === state.pitch) return; // Keep a synchronous rejection warning.
        update({ pitch, ...(state.error === speedWarning ? { error: null } : {}) });
      };
      player.ontimeupdate = () => {
        if (audio.current !== player) return;
        // Output changes need not produce a sinkchange event.
        checkLiveOutput();
        update({ time: player.currentTime });
      };
      player.onended = () => {
        const state = current.current;
        if (audio.current !== player || !state || !player.ended || player.error) return;
        attempt.current++;
        if (preview.current) {
          preview.current = false;
          player.currentTime = state.cue;
          update({ status: 'paused', time: state.cue });
          return;
        }
        update({ status: 'ended', time: player.duration });
      };
      player.onerror = () => {
        if (audio.current === player) {
          preview.current = false;
          update({ status: 'error', error: 'Cannot decode file. Try MP3 or WAV.' });
        }
      };
      player.onplay = () => {
        if (audio.current !== player || player.paused || player.ended || player.error) return;
        const state = current.current;
        if (!state?.duration || state.status === 'playing' || state.status === 'error') return;
        if (graph.current && !graph.current.running()) {
          player.pause();
          update({ error: 'Audio interrupted. Press Play to resume.' });
          return;
        }
        if (blockUnsafeStart()) {
          player.pause();
          return;
        }
        abandonSwitch();
        cancelPending();
        attempt.current++;
        preview.current = false;
        update({ status: 'playing', time: player.currentTime, error: null });
      };
      player.onpause = () => {
        const state = current.current;
        if (audio.current !== player || !player.paused || player.ended || player.error || state?.status !== 'playing') return;
        // Native pause can reject the pending play promise after this event.
        attempt.current++;
        if (preview.current) {
          preview.current = false;
          player.currentTime = state.cue;
        }
        update({ status: 'paused', time: player.currentTime });
      };
      if (!ready) player.src = URL.createObjectURL(file);
    }
    function play(asPreview = false) {
      abandonSwitch();
      cancelPending();
      const p = audio.current;
      if (!p) return remote.play();
      // Play during a held cue commits the preview without restarting audio.
      if (!asPreview) preview.current = false;
      const state = current.current;
      if (!state || !state.duration || state.status === 'playing' || state.status === 'error') return;
      if (blockUnsafeStart()) {
        preview.current = false;
        return;
      }
      if (p.ended) p.currentTime = 0;
      const ticket = ++attempt.current;
      update({ status: 'playing', error: null });
      const resumed = graph.current?.resume().then(() => {
        // The destination can change while resume is pending, before timeupdate.
        if (attempt.current === ticket) checkLiveOutput();
      });
      void Promise.all([resumed, p.play()]).catch(() => {
        const active = current.current;
        if (attempt.current !== ticket || active?.status !== 'playing') return;
        // Media can advance before the mixer resumes. Play may also latch a held cue.
        const returnToCue = preview.current;
        pause();
        if (returnToCue) seek(active.cue);
        update({ error: 'Playback blocked. Press play to retry.' });
      });
    }
    function pause() {
      const p = audio.current;
      if (!p) return remote.pause();
      attempt.current++;
      preview.current = false;
      p.pause();
      update({ status: 'paused', time: p.currentTime });
    }
    function seek(seconds: number) {
      const p = audio.current;
      if (!p) return remote.seek(seconds);
      if (!current.current?.duration || !Number.isFinite(seconds)) return;
      if (!Number.isFinite(p.duration) || p.duration <= 0) return;
      p.currentTime = Math.max(0, Math.min(seconds, p.duration));
      update({ time: p.currentTime, ...(current.current.status === 'ended' ? { status: 'paused' as const } : {}) });
    }
    const api: HybridApi = {
      ...remote, loadFile, canLoad, play, pause, seek,
      async load(track) {
        if (!canLoad() || routing.current.split) return;
        if (current.current?.duration && current.current.status !== 'error') {
          abandonSwitch();
          cancelPending();
          update({ switching: true, error: null });
          switchTimer.current = setTimeout(() => abandonSwitch('Stream timed out. Original track kept.'), REPLACEMENT_TIMEOUT_MS);
          await replacement.stage(track);
          return;
        }
        dispose();
        setLocal(null);
        await remote.load(track);
      },
      eject() {
        if (!canLoad()) return;
        dispose();
        setLocal(null);
        remote.eject();
      },
      toggle() {
        if (!audio.current) {
          cancelPending();
          return remote.toggle();
        }
        if (preview.current) { play(); return; }
        if (current.current?.status === 'playing') pause();
        else play();
      },
      nudge(delta) {
        if (!audio.current) return remote.nudge(delta);
        seek(audio.current.currentTime + delta);
      },
      setPitch(value) {
        if (!audio.current || !Number.isFinite(value)) return;
        const pitch = Math.round(Math.min(8, Math.max(-8, value)) * 10) / 10;
        try {
          audio.current.playbackRate = 1 + pitch / 100;
        } catch {
          update({ error: speedWarning });
          return;
        }
        const actual = pitchPercent(audio.current.playbackRate);
        update({
          pitch: actual,
          ...(actual !== pitch ? { error: speedWarning } : current.current?.error === speedWarning ? { error: null } : {}),
        });
      },
      route(settings) {
        if (settings.split) abandonSwitch();
        // A native play event may still be queued when leaving split mode.
        if (routing.current.split && !graph.current && !settings.split && audio.current && !audio.current.paused) audio.current.pause();
        routing.current = settings;
        applyMix();
      },
      setVolume(value) {
        if (!Number.isFinite(value)) return;
        volume.current = Math.min(1, Math.max(0, value / 100));
        applyMix();
        remote.setVolume(value);
      },
      cuePress() {
        const state = current.current;
        cancelPending();
        if (!state || !audio.current) return remote.cuePress();
        // Setting a cue keeps this file even when a provider confirmation arrives later.
        abandonSwitch();
        if (state.status !== 'playing' && blockUnsafeStart()) return;
        const time = audio.current.currentTime;
        switch (cuePressAction(state.status, time, state.cue, LOCAL_CUE_TOLERANCE_SECONDS)) {
          case 'return': pause(); seek(state.cue); break;
          case 'set': update({ cue: time }); break;
          case 'preview': preview.current = true; play(true); break;
        }
      },
      cueRelease() {
        if (!current.current) return remote.cueRelease();
        if (!preview.current) return;
        pause();
        seek(current.current.cue);
      },
    };
    function settleSwitch(state: DeckState) {
      if (switchTimer.current === null) return;
      if (state.status === 'error') {
        abandonSwitch('Stream unavailable. Original track kept.');
      } else if (state.status === 'ready' && state.cueConfirmed) {
        if (routing.current.split || !canLoad()) { abandonSwitch(); return; }
        dispose();
        setLocal(null);
      }
    }
    return { api, dispose, settleSwitch };
  }, [remote, replacement]);

  useEffect(() => controls.dispose, [controls]);
  useEffect(() => { controls.settleSwitch(stream); }, [controls, stream]);
  return [local ?? stream, controls.api];
}
