import { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Track } from '@/types/track';
import { crossfadeGains, deckVolume } from '@/lib/mixer';
import { DeckPanel } from './DeckPanel';
import { DECK_PLAYING_NOTICE, deckKeyForCode, isTypingTarget } from './deckLogic';
import { flat } from './channelGraph';
import { Mixer } from './Mixer';
import type { MixerValues } from './Mixer';
import { useHybridDeck } from './useHybridDeck';
import type { DeckApi, DeckId, DeckState } from './useDeck';

export interface DecksLibraryApi {
  load: (deck: DeckId, track: Track) => void;
  loaded: { A: Track | null; B: Track | null };
  /** A playing deck refuses loads; the library can show that on its A / B buttons. */
  playing: { A: boolean; B: boolean };
}

export interface DecksViewProps {
  filesOnly?: boolean;
  library: Track[];
  /** `failedIds`: videos a deck already found unplayable for this track. */
  resolveVideoId: (track: Track, failedIds: string[]) => Promise<string | null>;
  onExit?: () => void;
  /** Replaces the default title strip (the workspace puts its mode switch here). */
  header?: ReactNode;
  /** The lead renders the track library here and wires its rows to `api.load`. */
  renderLibrary?: (api: DecksLibraryApi) => ReactNode;
  /**
   * True only while the decks are visible. When false the view stays mounted
   * (the music keeps playing) but its key handlers and animation are inert and
   * the library is not rendered.
   */
  active?: boolean;
  /** Called, only on change, with whether at least one deck holds a track. */
  onEngagedChange?: (engaged: boolean) => void;
}

const INITIAL_MIXER: MixerValues = {
  eqA: flat, eqB: flat,
  split: false, phones: 0.25, listen: null,
  channelA: 1,
  channelB: 1,
  crossfader: 0.5,
  master: 0.8,
  curve: 'smooth',
};

const NOTICE_MS = 4000;

/** One line that sets expectations: what v1 does and what it cannot do yet. */
export const DECKS_NOTE = 'File or drop audio for ±8% pitch. YouTube has fixed speeds.';

export function DecksView({
  filesOnly = false,
  library,
  resolveVideoId,
  onExit,
  renderLibrary,
  header,
  active = true,
  onEngagedChange,
}: DecksViewProps) {
  const [mixer, setMixer] = useState<MixerValues>(INITIAL_MIXER);
  const [stateA, apiA] = useHybridDeck({ resolveVideoId });
  const [stateB, apiB] = useHybridDeck({ resolveVideoId });

  const { channelA, channelB, crossfader, master, curve } = mixer;
  const gains = useMemo(() => crossfadeGains(crossfader, curve), [crossfader, curve]);
  const volA = deckVolume(channelA, gains.a, master);
  const volB = deckVolume(channelB, gains.b, master);

  useEffect(() => {
    apiA.setVolume(volA);
  }, [apiA, volA]);
  useEffect(() => {
    apiB.setVolume(volB);
  }, [apiB, volB]);

  const localA = 'processed' in stateA && stateA.processed;
  const localB = 'processed' in stateB && stateB.processed;
  const splitReady = (localA || localB) && (localA || stateA.status === 'empty') && (localB || stateB.status === 'empty');
  useLayoutEffect(() => {
    apiA.route({ eq: mixer.eqA, split: mixer.split, monitor: mixer.listen === 'A' ? mixer.phones : 0 });
    apiB.route({ eq: mixer.eqB, split: mixer.split, monitor: mixer.listen === 'B' ? mixer.phones : 0 });
  }, [apiA, apiB, mixer]);
  useEffect(() => {
    if ((!localA && mixer.listen === 'A') || (!localB && mixer.listen === 'B'))
      setMixer(m => ({ ...m, listen: null }));
  }, [localA, localB, mixer.listen]);

  const onMixerChange = useCallback((patch: Partial<MixerValues>) => {
    setMixer((m) => ({ ...m, ...patch }));
  }, []);

  const libraryRef = useRef(library);
  useEffect(() => {
    libraryRef.current = library;
  }, [library]);

  const [notices, setNotices] = useState<{ A: string | null; B: string | null }>({ A: null, B: null });
  const noticeTimers = useRef<{ A: ReturnType<typeof setTimeout> | null; B: ReturnType<typeof setTimeout> | null }>({
    A: null,
    B: null,
  });
  const clearNotice = useCallback((deck: DeckId) => {
    const timers = noticeTimers.current;
    if (timers[deck]) clearTimeout(timers[deck]);
    timers[deck] = null;
    setNotices((n) => (n[deck] === null ? n : { ...n, [deck]: null }));
  }, []);
  const showNotice = useCallback(
    (deck: DeckId, message = DECK_PLAYING_NOTICE(deck)) => {
      clearNotice(deck);
      setNotices((n) => ({ ...n, [deck]: message }));
      noticeTimers.current[deck] = setTimeout(() => clearNotice(deck), NOTICE_MS);
    },
    [clearNotice],
  );
  useEffect(() => {
    const timers = noticeTimers.current;
    return () => {
      for (const deck of ['A', 'B'] as const) {
        if (timers[deck]) clearTimeout(timers[deck]);
        timers[deck] = null;
      }
    };
  }, []);

  const playingA = stateA.status === 'playing';
  const playingB = stateB.status === 'playing';
  // Once a deck is paused the "pause it first" message has done its job.
  useEffect(() => {
    if (!playingA) clearNotice('A');
  }, [playingA, clearNotice]);
  useEffect(() => {
    if (!playingB) clearNotice('B');
  }, [playingB, clearNotice]);

  /** The one path every load takes (row buttons, row click, drop): a playing deck is never loaded over. */
  const loadDeck = useCallback(
    (deck: DeckId, track: Track) => {
      if (filesOnly) {
        showNotice(deck, 'Use File or drop local audio here. Play library tracks in Crate.');
        return;
      }
      if (mixer.split) {
        showNotice(deck, 'Turn off Split Cue before loading a YouTube stream.');
        return;
      }
      const api = deck === 'A' ? apiA : apiB;
      if (!api.canLoad()) {
        showNotice(deck);
        return;
      }
      clearNotice(deck);
      void api.load(track);
    },
    [apiA, apiB, showNotice, clearNotice, mixer.split, filesOnly],
  );

  const dropOn = useCallback(
    (deck: DeckId) => (trackId: string) => {
      const track = libraryRef.current.find((t) => t.id === trackId);
      if (track) loadDeck(deck, track);
    },
    [loadDeck],
  );
  const dropA = useMemo(() => dropOn('A'), [dropOn]);
  const dropB = useMemo(() => dropOn('B'), [dropOn]);

  const engaged = stateA.status !== 'empty' || stateB.status !== 'empty';
  const engagedCb = useRef(onEngagedChange);
  useEffect(() => {
    engagedCb.current = onEngagedChange;
  });
  const reportedRef = useRef(false);
  useEffect(() => {
    if (reportedRef.current === engaged) return;
    reportedRef.current = engaged;
    engagedCb.current?.(engaged);
  }, [engaged]);
  useEffect(
    () => () => {
      if (!reportedRef.current) return;
      reportedRef.current = false;
      engagedCb.current?.(false);
    },
    [],
  );

  // Latest deck state/api for the window key handler.
  const keyRef = useRef<{ A: [DeckState, DeckApi]; B: [DeckState, DeckApi] }>({
    A: [stateA, apiA],
    B: [stateB, apiB],
  });
  useEffect(() => {
    keyRef.current = { A: [stateA, apiA], B: [stateB, apiB] };
  });

  // Registered only while the decks are visible. A CUE key held when the
  // handler goes away is released, so a preview never gets stuck.
  useEffect(() => {
    if (!active) return;
    const held = new Set<string>();
    const releaseAll = () => {
      // Pointer previews are not in the keyboard set. Both releases are
      // idempotent and leave normal or latched playback alone.
      keyRef.current.A[1].cueRelease();
      keyRef.current.B[1].cueRelease();
      held.clear();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = deckKeyForCode(e.code);
      if (!key || isTypingTarget(e.target)) return;
      // Swallow repeats too, so a held P never reaches the app's own P shortcut.
      e.stopPropagation();
      e.preventDefault();
      if (e.repeat) return;
      const { A, B } = keyRef.current;
      if (key === 'playA') A[1].toggle();
      else if (key === 'playB') B[1].toggle();
      else if (key === 'cueA') {
        held.add(e.code);
        A[1].cuePress();
      } else {
        held.add(e.code);
        B[1].cuePress();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!held.delete(e.code)) return;
      (e.code === 'KeyA' ? keyRef.current.A : keyRef.current.B)[1].cueRelease();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    const onVisibility = () => { if (document.hidden) releaseAll(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', releaseAll);
      releaseAll();
    };
  }, [active]);

  const libraryApi = useMemo<DecksLibraryApi>(
    () => ({
      load: loadDeck,
      loaded: { A: stateA.track, B: stateB.track },
      playing: { A: playingA, B: playingB },
    }),
    [loadDeck, stateA.track, stateB.track, playingA, playingB],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto bg-background text-foreground">
      {header ?? (
        <header className="flex shrink-0 items-center gap-3 px-1">
          <h2 className="font-sans text-sm font-bold uppercase tracking-[0.14em] text-primary">Decks</h2>
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{DECKS_NOTE}</p>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-9 rounded-md border border-border bg-muted px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Exit decks
            </button>
          )}
        </header>
      )}

      <div className="flex shrink-0 items-stretch gap-3">
        <DeckPanel split={mixer.split} id="A" state={stateA} api={apiA} onDropTrackId={dropA} notice={notices.A} active={active} />
        <Mixer
          {...mixer}
          localA={localA}
          localB={localB}
          splitReady={splitReady}
          onChange={onMixerChange}
          levelA={volA / 100}
          levelB={volB / 100}
        />
        <DeckPanel split={mixer.split} id="B" state={stateB} api={apiB} onDropTrackId={dropB} notice={notices.B} active={active} mirrored />
      </div>

      <div className="min-h-[180px] flex-1">{active ? renderLibrary?.(libraryApi) : null}</div>
    </div>
  );
}
