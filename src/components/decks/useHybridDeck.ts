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
  processed: boolean;
  pitch: number;
}

/** Each deck owns one local transport. Files never enter the library or sync. */
export function useHybridDeck(options: Parameters<typeof useDeck>[0]): [FileDeck | DeckState, HybridApi] {
  const [stream, remote] = useDeck(options);
  const [local, setLocal] = useState<FileDeck | null>(null);
  const current = useRef<FileDeck | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const graph = useRef<ReturnType<typeof connectFile> | null>(null);
  const routing = useRef<Routing>(normal);
  const volume = useRef(1);
  const preview = useRef(false);
  const attempt = useRef(0);

  const controls = useMemo(() => {
    function update(patch: Partial<FileDeck>) {
      if (!current.current) return;
      current.current = { ...current.current, ...patch };
      setLocal(current.current);
    }
    function applyMix() {
      if (graph.current) graph.current.set(volume.current, routing.current);
      else if (audio.current) audio.current.volume = routing.current.split ? 0 : volume.current;
    }
    function dispose() {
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
      return current.current ? current.current.status !== 'playing' : remote.canLoad();
    }
    function loadFile(file: File) {
      if (!canLoad()) return;
      remote.eject();
      dispose();
      const player = new Audio();
      audio.current = player;
      try {
        graph.current = connectFile(player);
      } catch {
        // Keep plain stereo playback available on browsers without Web Audio.
        graph.current = null;
      }
      applyMix();
      player.preservesPitch = false;
      player.preload = 'auto';
      current.current = {
        track: {
          id: 'local:' + file.name, title: file.name, artist: 'Local audio', album: '',
          genre: '', year: 0, label: '', duration: 0, coverUrl: '', youtubeId: '', source: 'collection',
        },
        status: 'loading', duration: 0, videoId: null, time: 0, cue: 0,
        processed: !!graph.current, pitch: 0, error: null, retryable: false,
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
      player.ontimeupdate = () => {
        if (audio.current === player) update({ time: player.currentTime });
      };
      player.onended = () => {
        if (audio.current === player) {
          preview.current = false;
          update({ status: 'ended', time: player.duration });
        }
      };
      player.onerror = () => {
        if (audio.current === player) {
          preview.current = false;
          update({ status: 'error', error: 'Cannot decode file. Try MP3 or WAV.' });
        }
      };
      player.onpause = () => {
        if (audio.current === player && player.paused && !player.ended && current.current?.status === 'playing')
          update({ status: 'paused', time: player.currentTime });
      };
      player.src = URL.createObjectURL(file);
    }
    function play(asPreview = false) {
      const p = audio.current;
      if (!p) return remote.play();
      // Play during a held cue commits the preview without restarting audio.
      if (!asPreview) preview.current = false;
      const state = current.current;
      if (!state || !state.duration || state.status === 'playing' || state.status === 'error') return;
      if (p.ended) p.currentTime = 0;
      const ticket = ++attempt.current;
      update({ status: 'playing', error: null });
      const resumed = graph.current?.resume();
      void Promise.all([resumed, p.play()]).catch(() => {
        if (attempt.current === ticket && current.current?.status !== 'error') {
          p.pause();
          preview.current = false;
          update({ status: 'paused', error: 'Playback blocked. Press play to retry.' });
        }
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
      p.currentTime = Math.max(0, Math.min(seconds, p.duration));
      update({ time: p.currentTime, ...(current.current.status === 'ended' ? { status: 'paused' as const } : {}) });
    }
    const api: HybridApi = {
      ...remote, loadFile, canLoad, play, pause, seek,
      async load(track) {
        if (!canLoad()) return;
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
        if (!audio.current) return remote.toggle();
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
        audio.current.playbackRate = 1 + pitch / 100;
        update({ pitch });
      },
      route(settings) {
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
        if (!state || !audio.current) return remote.cuePress();
        const time = audio.current.currentTime;
        switch (cuePressAction(state.status, time, state.cue)) {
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
    return { api, dispose };
  }, [remote]);

  useEffect(() => controls.dispose, [controls]);
  return [local ?? stream, controls.api];
}
