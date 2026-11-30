import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Track } from '@/types/track';
import { crossfadeGains, deckVolume } from '@/lib/mixer';
import { DeckPanel } from './DeckPanel';
import { Mixer } from './Mixer';
import type { MixerValues } from './Mixer';
import { useDeck } from './useDeck';
import type { DeckApi, DeckId, DeckState } from './useDeck';

export interface DecksLibraryApi {
  load: (deck: DeckId, track: Track) => void;
  loaded: { A: Track | null; B: Track | null };
}

export interface DecksViewProps {
  library: Track[];
  /** `failedIds`: videos a deck already found unplayable for this track. */
  resolveVideoId: (track: Track, failedIds: string[]) => Promise<string | null>;
  onExit?: () => void;
  /** Replaces the default title strip (the workspace puts its mode switch here). */
  header?: ReactNode;
  /** The lead renders the track library here and wires its rows to `api.load`. */
  renderLibrary?: (api: DecksLibraryApi) => ReactNode;
}

const INITIAL_MIXER: MixerValues = {
  channelA: 1,
  channelB: 1,
  crossfader: 0.5,
  master: 0.8,
  curve: 'smooth',
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** One line that sets expectations: what v1 does and what it cannot do yet. */
export const DECKS_NOTE = 'Two decks, one mixer. Pitch is locked on YouTube streams.';

export function DecksView({ library, resolveVideoId, onExit, renderLibrary, header }: DecksViewProps) {
  const [mixer, setMixer] = useState<MixerValues>(INITIAL_MIXER);
  const [stateA, apiA] = useDeck({ resolveVideoId });
  const [stateB, apiB] = useDeck({ resolveVideoId });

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

  const onMixerChange = useCallback((patch: Partial<MixerValues>) => {
    setMixer((m) => ({ ...m, ...patch }));
  }, []);

  const libraryRef = useRef(library);
  useEffect(() => {
    libraryRef.current = library;
  }, [library]);

  const loadDeck = useCallback(
    (deck: DeckId, track: Track) => {
      void (deck === 'A' ? apiA : apiB).load(track);
    },
    [apiA, apiB],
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

  // Latest deck state/api for the window key handler, which is registered once.
  const keyRef = useRef<{ A: [DeckState, DeckApi]; B: [DeckState, DeckApi] }>({
    A: [stateA, apiA],
    B: [stateB, apiB],
  });
  useEffect(() => {
    keyRef.current = { A: [stateA, apiA], B: [stateB, apiB] };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target)) return;
      const key = e.key.toLowerCase();
      const cue = (deck: DeckId) => {
        const [s, api] = keyRef.current[deck];
        if (s.status === 'playing') api.jumpToCue();
        else api.setCue();
      };
      if (key === 'q') keyRef.current.A[1].toggle();
      else if (key === 'p') keyRef.current.B[1].toggle();
      else if (key === 'a') cue('A');
      else if (key === 'l') cue('B');
      else return;
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const libraryApi = useMemo<DecksLibraryApi>(
    () => ({ load: loadDeck, loaded: { A: stateA.track, B: stateB.track } }),
    [loadDeck, stateA.track, stateB.track],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 bg-background text-foreground">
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
        <DeckPanel id="A" state={stateA} api={apiA} onDropTrackId={dropA} />
        <Mixer
          channelA={channelA}
          channelB={channelB}
          crossfader={crossfader}
          master={master}
          curve={curve}
          onChange={onMixerChange}
          levelA={volA / 100}
          levelB={volB / 100}
        />
        <DeckPanel id="B" state={stateB} api={apiB} onDropTrackId={dropB} mirrored />
      </div>

      <div className="min-h-0 flex-1">{renderLibrary?.(libraryApi)}</div>
    </div>
  );
}
