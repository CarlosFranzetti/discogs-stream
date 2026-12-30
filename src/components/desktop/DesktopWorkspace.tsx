import { useCallback, useEffect, useMemo, useState } from 'react';
import { Columns2, Columns3, Disc3, Library, Square } from 'lucide-react';
import type { Track } from '@/types/track';
import { PlaylistPanel, type PlaylistPanelProps } from '@/components/playlist/PlaylistPanel';
import { DECK_PLAYING_NOTICE } from '@/components/decks/deckLogic';
import { DecksView, type DecksLibraryApi } from '@/components/decks/DecksView';

/**
 * The desktop workspace, shown beside the player at ≥1024px.
 *
 * Crate mode: one to three playlist views side by side. Each view is the
 * same panel the phone shows in its slide-in sheet (queue, filters,
 * playlists, editor), so nothing has to be learned twice — but with two of
 * them open, building a playlist is a matter of dragging rows across, or
 * pressing + to add to the playlist open next door.
 *
 * Decks mode: two turntables and a mixer, with the library underneath.
 */

export type WorkspaceMode = 'crate' | 'decks';

const PANES_KEY = 'discogs_stream_desktop_panes_v1';
const MAX_PANES = 3;

type SharedPanelProps = Omit<
  PlaylistPanelProps,
  'variant' | 'initialTab' | 'quickAddPlaylistId' | 'onOpenPlaylistChange' | 'rowActions' | 'renderTitle' | 'isOpen' | 'onClose'
>;

export interface DesktopWorkspaceProps {
  panel: SharedPanelProps;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  /** The whole library, for the decks. */
  library: Track[];
  /** Finds a playable video for a track that has none yet. */
  resolveVideoId: (track: Track, failedIds: string[]) => Promise<string | null>;
  /**
   * Hides the whole workspace (display none) without unmounting anything, so
   * deck playback continues. No key handler reacts while hidden.
   */
  hidden?: boolean;
  /** Called, only on change, with whether at least one deck holds a track. */
  onDecksEngagedChange?: (engaged: boolean) => void;
}

function readPaneCount(): number {
  try {
    const n = Number(localStorage.getItem(PANES_KEY));
    if (Number.isInteger(n) && n >= 1 && n <= MAX_PANES) return n;
  } catch {
    // Private mode or blocked storage: fall through to the default.
  }
  return typeof window !== 'undefined' && window.innerWidth >= 1500 ? 3 : 2;
}

export function DesktopWorkspace({
  panel,
  mode,
  onModeChange,
  library,
  resolveVideoId,
  hidden = false,
  onDecksEngagedChange,
}: DesktopWorkspaceProps) {
  // The decks mount on first entry to Decks and stay mounted from then on:
  // unmounting would destroy both players and cut the mix.
  const [decksOpened, setDecksOpened] = useState(mode === 'decks');
  if (mode === 'decks' && !decksOpened) setDecksOpened(true);
  const decksVisible = mode === 'decks' && !hidden;

  const [paneCount, setPaneCount] = useState(readPaneCount);
  // Which playlist each view has open in its editor — the neighbour's open
  // playlist is where a view's + button adds to.
  const [openByPane, setOpenByPane] = useState<(string | null)[]>([null, null, null]);

  useEffect(() => {
    try {
      localStorage.setItem(PANES_KEY, String(paneCount));
    } catch {
      // Not persisted this session; the default applies next time.
    }
  }, [paneCount]);

  const reporters = useMemo(
    () => Array.from({ length: MAX_PANES }, (_, i) => (id: string | null) => {
      setOpenByPane((prev) => (prev[i] === id ? prev : prev.map((v, j) => (j === i ? id : v))));
    }),
    [],
  );

  const quickAddFor = useCallback(
    (pane: number): string | null => {
      for (let j = 0; j < paneCount; j++) {
        if (j !== pane && openByPane[j]) return openByPane[j];
      }
      return null;
    },
    [openByPane, paneCount],
  );

  const quickAddName = (pane: number) => {
    const id = quickAddFor(pane);
    return id ? panel.userPlaylists?.find((p) => p.id === id)?.name ?? null : null;
  };

  return (
    <section
      aria-label="Workspace"
      hidden={hidden}
      className={hidden ? 'hidden' : 'hidden lg:flex flex-col flex-1 min-w-0 h-full bg-background'}
    >
      {decksOpened && (
        <div hidden={!decksVisible} className={decksVisible ? 'flex-1 min-h-0 min-w-0' : 'hidden'}>
          <DecksView
            filesOnly
            library={library}
            resolveVideoId={resolveVideoId}
            active={decksVisible}
            onEngagedChange={onDecksEngagedChange}
            header={
              <div className="flex items-center gap-3 h-12 px-4 border-b border-border shrink-0">
                <ModeSwitch mode={mode} onModeChange={onModeChange} />
                <p className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
                  Drop local audio on A and B. Keys: Q / P play, A / L cue (hold to preview).
                </p>
              </div>
            }
            renderLibrary={(decks) => <DecksLibrary panel={panel} decks={decks} />}
          />
        </div>
      )}
      {mode === 'crate' && !hidden && (
        <>
          <div className="flex items-center gap-3 h-12 px-4 border-b border-border shrink-0">
            <ModeSwitch mode={mode} onModeChange={onModeChange} />
            <p className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
              {paneCount > 1
                ? 'Drag a track onto a playlist, or open a playlist in one view and press + in another.'
                : 'Add a second view to build playlists side by side.'}
            </p>
            <div role="group" aria-label="Number of views" className="flex items-center gap-1 p-1 rounded-lg bg-muted/50">
              {([[1, Square], [2, Columns2], [3, Columns3]] as const).map(([n, Icon]) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={paneCount === n}
                  aria-label={`${n} ${n === 1 ? 'view' : 'views'}`}
                  title={`${n} ${n === 1 ? 'view' : 'views'}`}
                  onClick={() => setPaneCount(n)}
                  className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                    paneCount === n ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-1 min-h-0 min-w-0">
            {Array.from({ length: paneCount }, (_, i) => {
              const target = quickAddName(i);
              return (
                <div key={i} className="flex flex-col flex-1 min-w-0 min-h-0 border-r border-border last:border-r-0">
                  <PlaylistPanel
                    {...panel}
                    variant="docked"
                    initialTab={i === 0 ? 'queue' : 'playlists'}
                    quickAddPlaylistId={quickAddFor(i)}
                    onOpenPlaylistChange={reporters[i]}
                  />
                  {target && (
                    <p className="shrink-0 px-4 py-1.5 border-t border-border text-[11px] text-muted-foreground truncate">
                      + adds to <span className="text-primary font-medium">{target}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The library under the decks: the usual queue view, with A / B load buttons
 * on every row. Its callbacks are memoised on what is loaded, because the
 * decks re-render ten times a second while playing and the list should not.
 */
function DecksLibrary({ panel, decks }: { panel: SharedPanelProps; decks: DecksLibraryApi }) {
  const { load } = decks;
  const loadedA = decks.loaded.A?.id ?? null;
  const loadedB = decks.loaded.B?.id ?? null;
  const playingA = decks.playing.A;
  const playingB = decks.playing.B;
  const queue = panel.playlist;

  // A row click loads the first free deck; A / B pick one.
  const onSelectTrack = useCallback((index: number) => {
    const track = queue[index];
    if (!track) return;
    if (!loadedA) load('A', track);
    else if (!loadedB) load('B', track);
  }, [queue, load, loadedA, loadedB]);

  const rowActions = useCallback((track: Track) => (
    <span className="flex items-center gap-1 shrink-0">
      {(['A', 'B'] as const).map((deck) => {
        const loaded = (deck === 'A' ? loadedA : loadedB) === track.id;
        const live = deck === 'A' ? playingA : playingB;
        return (
          <button
            key={deck}
            type="button"
            onClick={() => load(deck, track)}
            aria-label={`Load ${track.title} on deck ${deck}`}
            title={live ? DECK_PLAYING_NOTICE(deck) : `Load on deck ${deck}`}
            className={`w-8 h-8 rounded-md text-[11px] font-bold border transition-colors ${
              loaded
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted text-muted-foreground border-transparent hover:text-foreground hover:border-border'
            } ${live ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {deck}
          </button>
        );
      })}
    </span>
  ), [load, loadedA, loadedB, playingA, playingB]);

  return (
    <div className="flex flex-col flex-1 min-h-0 border-t border-border">
      <PlaylistPanel
        {...panel}
        variant="docked"
        initialTab="queue"
        onSelectTrack={onSelectTrack}
        rowActions={rowActions}
      />
    </div>
  );
}

export function ModeSwitch({ mode, onModeChange }: { mode: WorkspaceMode; onModeChange: (mode: WorkspaceMode) => void }) {
  return (
    <div role="group" aria-label="Workspace mode" className="flex items-center gap-1 p-1 rounded-lg bg-muted/50 shrink-0">
      {([['crate', 'Crate', Library], ['decks', 'Decks', Disc3]] as const).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => onModeChange(value)}
          className={`h-8 px-3 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            mode === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Icon className="w-3.5 h-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}
