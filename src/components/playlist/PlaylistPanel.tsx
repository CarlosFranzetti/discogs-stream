import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Track } from '@/types/track';
import {
  Music, Heart, ShoppingCart, Disc3, User, Ban, Search, X,
  ListMusic, Plus, Play, Check, ArrowLeft, ChevronRight, Pencil,
} from 'lucide-react';
import { useSettings } from '@/hooks/useSettings';
import { useWantlistPrices } from '@/hooks/useWantlistPrices';
import type { UserPlaylist } from '@/hooks/useUserPlaylists';
import type { ContextStart } from '@/hooks/usePlayer';
import {
  EMPTY_FACETS, countSelected, facetsWithChoices, filterTracks, formatRuntime,
  parseSearchTerms, textCollator, FACET_KEYS, type FacetKey, type FacetSelections,
} from '@/lib/facets';
import { getTrackDragData, hasTrackDragData, setTrackDragData } from '@/lib/dnd';
import { FacetRail, type PickerTarget, type SortKey } from './FacetRail';
import { FacetPicker } from './FacetPicker';
import { PlaylistEditor } from './PlaylistEditor';
import { SourceType } from '../SourceFilters';

/** How long the Undo bar stays up. */
const UNDO_MS = 6000;

function sortValue(track: Track, key: SortKey): string | number {
  switch (key) {
    case 'artist': return track.artist;
    case 'title': return track.title;
    case 'genre': return track.genre || '';
    case 'label': return track.label || '';
    case 'year': return track.year || 0;
    default: return 0;
  }
}

/** Row heights drive the virtualizer's initial estimate; real heights are
 *  measured after mount, so these only need to be close. */
const ROW_HEIGHT_TIGHT = 44;
const ROW_HEIGHT_NORMAL = 61;

export interface PlaylistPanelProps {
  /** 'sheet' = the phone's slide-in panel; 'docked' = a permanent desktop pane. */
  variant?: 'sheet' | 'docked';
  /** Only meaningful in a sheet; a docked pane is always open. */
  isOpen?: boolean;
  /** Called after a track is picked or a playlist is started (a sheet closes; a pane does nothing). */
  onClose?: () => void;
  /** Tab a pane starts on. */
  initialTab?: 'queue' | 'playlists';
  /** Wraps the title: the sheet passes Radix's SheetTitle (required for a11y); a pane uses a plain h2. */
  renderTitle?: (children: ReactNode, className: string) => ReactNode;
  /** Desktop: a playlist open in a neighbouring pane. The row + adds straight to it. */
  quickAddPlaylistId?: string | null;
  /** Reports which playlist this panel has open in its editor (null when none). */
  onOpenPlaylistChange?: (playlistId: string | null) => void;
  /** Extra per-row controls, rendered before the + (the decks' A / B load buttons). */
  rowActions?: (track: Track) => ReactNode;
  /** Replace the active sources in one go (the All / Collection / Wantlist switch). */
  onSetSources?: (sources: SourceType[]) => void;
  playlist: Track[];
  currentIndex: number;
  onSelectTrack: (index: number) => void;
  isDiscogsAuthenticated: boolean;
  discogsUsername?: string;
  onDisconnectDiscogs: () => void;
  isUserLoggedIn: boolean;
  userEmail?: string;
  onSignOut: () => void;
  activeSources?: SourceType[];
  onToggleSource?: (source: SourceType) => void;
  /** Sources present in the full library — chip visibility must not depend on
   *  the filtered playlist, or toggling a source off hides its chip forever. */
  availableSources?: SourceType[];
  /** The whole library (not the queue, which narrows to the playing playlist)
   *  — what playlists resolve against and what "Add tracks" offers. */
  libraryTracks?: Track[];
  // User playlists
  userPlaylists?: UserPlaylist[];
  activePlaylistId?: string | null;
  onPlayPlaylist?: (id: string, start?: ContextStart) => void;
  onExitPlaylist?: () => void;
  onCreatePlaylist?: (name: string, trackIds?: string[]) => UserPlaylist | void;
  onDeletePlaylist?: (id: string) => void;
  onRestorePlaylist?: (playlist: UserPlaylist, index: number) => void;
  onRenamePlaylist?: (id: string, name: string) => void;
  onAddTrackToPlaylist?: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onMoveTrackInPlaylist?: (playlistId: string, trackId: string, beforeTrackId: string | null) => void;
  onSetPlaylistTracks?: (playlistId: string, trackIds: string[]) => void;
  /** Playlists could not be written to this device (quota / private mode). */
  playlistsStorageError?: boolean;
  /** The library is still loading or expanding releases into tracks. */
  libraryLoading?: boolean;
}

export const PlaylistPanel = memo(function PlaylistPanel({
  variant = 'sheet',
  isOpen = true,
  onClose,
  initialTab = 'queue',
  renderTitle,
  quickAddPlaylistId = null,
  onOpenPlaylistChange,
  rowActions,
  onSetSources,
  playlist,
  currentIndex,
  onSelectTrack,
  isDiscogsAuthenticated,
  discogsUsername,
  onDisconnectDiscogs: _onDisconnectDiscogs,
  isUserLoggedIn,
  userEmail,
  onSignOut: _onSignOut,
  activeSources,
  onToggleSource,
  availableSources,
  libraryTracks,
  userPlaylists = [],
  activePlaylistId = null,
  onPlayPlaylist,
  onExitPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRestorePlaylist,
  onRenamePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onMoveTrackInPlaylist,
  onSetPlaylistTracks,
  playlistsStorageError = false,
  libraryLoading = false,
}: PlaylistPanelProps) {
  const isDocked = variant === 'docked';
  const [tab, setTab] = useState<'queue' | 'playlists'>(initialTab);
  const [dropActive, setDropActive] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('none');
  // One rail, one picker: a facet (or Sort) takes over the panel body while
  // it is being chosen, so the panel never grows however many labels exist.
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [facetSelections, setFacetSelections] = useState<FacetSelections>(EMPTY_FACETS);
  const [saveOpen, setSaveOpen] = useState(false);
  const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    key: number; message: string; actionLabel?: string; run?: () => void;
  } | null>(null);
  const [addingTrackId, setAddingTrackId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const { settings } = useSettings();
  const isTight = settings.playlistSize === 'tight';

  // Debounced search: filtering a 2k-track library on every keystroke made
  // typing visibly lag. The input stays instant; the filter trails it.
  useEffect(() => {
    const id = window.setTimeout(() => setSearchQuery(searchInput), 150);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  // Source chips show whenever both sources exist in the LIBRARY (prop from
  // the player, falling back to the playlist for older callers) — never gated
  // on the filtered playlist, which loses a source the moment it's toggled off.
  const libHasCollection = availableSources
    ? availableSources.includes('collection')
    : playlist.some(t => t.source === 'collection');
  const libHasWantlist = availableSources
    ? availableSources.includes('wantlist')
    : playlist.some(t => t.source === 'wantlist');
  const showSourceFilter = (libHasCollection && libHasWantlist) && activeSources !== undefined;

  // id -> queue index. The row loop used playlist.indexOf(track), which is
  // O(n) per row and so O(n²) per render; at 10k tracks that alone is tens of
  // milliseconds of every scroll frame.
  const indexById = useMemo(() => {
    const m = new Map<string, number>();
    playlist.forEach((t, i) => m.set(t.id, i));
    return m;
  }, [playlist]);

  // Facets worth a chip: two or more values in the queue, or already applied.
  // One pass over the queue, and only when the queue itself changes — not on
  // every selection change.
  const choiceFacets = useMemo(() => facetsWithChoices(playlist), [playlist]);
  const availableFacets = useMemo(
    () => FACET_KEYS.filter((facet) => facetSelections[facet].length > 0 || choiceFacets.includes(facet)),
    [choiceFacets, facetSelections],
  );

  const activeFacetCount = countSelected(facetSelections);
  const searchTerms = useMemo(() => parseSearchTerms(searchQuery), [searchQuery]);

  // Search spans title, artist, album, label and year; multi-word queries
  // match on every term. Facets are OR within one, AND across (src/lib/facets).
  const displayedPlaylist = useMemo(
    () => filterTracks(playlist, searchTerms, facetSelections),
    [playlist, searchTerms, facetSelections],
  );

  const sortedPlaylist = useMemo(() => {
    if (sortBy === 'none') return displayedPlaylist;
    return [...displayedPlaylist].sort((a, b) => {
      const va = sortValue(a, sortBy);
      const vb = sortValue(b, sortBy);
      if (typeof va === 'number' && typeof vb === 'number') return va - vb;
      return textCollator.compare(String(va), String(vb));
    });
  }, [displayedPlaylist, sortBy]);

  // Phase B1 — wantlist marketplace prices. requestPrices dedupes internally
  // and throttles to ~1 req/s; only fetch while the sheet is actually open,
  // capped so a huge wantlist doesn't queue an hour of lookups.
  const { getPriceForRelease, requestPrices } = useWantlistPrices();
  useEffect(() => {
    if (!isOpen) return;
    const ids = playlist
      .filter((t) => t.source === 'wantlist' && t.discogsReleaseId)
      .map((t) => t.discogsReleaseId as number)
      .slice(0, 40);
    if (ids.length) requestPrices(ids);
  }, [isOpen, playlist, requestPrices]);

  // Phase A4 — total runtime of the visible queue (DJs think in minutes, not
  // track counts). Formats as h:mm for hour+ crates, m:ss below that.
  const totalSeconds = sortedPlaylist.reduce((sum, t) => sum + (t.duration || 0), 0);
  const totalRuntime = formatRuntime(totalSeconds);

  // Virtualized list. A 1800-track queue rendered ~1800 rows and fired ~1800
  // cover-image requests on open; only the visible window is mounted now.
  // A plain overflow container is used rather than Radix ScrollArea so the
  // virtualizer owns a real scrolling element and mobile momentum scrolling
  // behaves natively.
  //
  // The scroll element is held in STATE, not a ref. Sheet content mounts
  // through a portal in a later commit than this component's own layout
  // effect, so with a plain ref the virtualizer saw `null`, rendered zero
  // rows, and stayed blank until something unrelated re-rendered the parent
  // (a busy library hid this; a quiet 25-track one showed an empty queue).
  // A callback ref that sets state forces the re-render the moment it mounts.
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: sortedPlaylist.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => (isTight ? ROW_HEIGHT_TIGHT : ROW_HEIGHT_NORMAL),
    overscan: 8,
    getItemKey: (i) => sortedPlaylist[i]?.id ?? i,
  });

  // Opening the sheet should land on the track that's playing, not at the top
  // of a 1800-row list the user then has to hunt through.
  useEffect(() => {
    if (!isOpen || tab !== 'queue' || !scrollEl) return;
    if (searchQuery || activeFacetCount > 0 || sortBy !== 'none') return;
    const pos = sortedPlaylist.findIndex((t) => indexById.get(t.id) === currentIndex);
    if (pos >= 0) {
      requestAnimationFrame(() => rowVirtualizer.scrollToIndex(pos, { align: 'center' }));
    }
    // Only when the list mounts — re-running while the user scrolls would
    // yank them back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tab, scrollEl]);

  const handleTrackClick = (track: Track) => {
    // Non-working tracks are display-only — not clickable
    if (track.workingStatus === 'non_working') return;
    const index = indexById.get(track.id);
    if (index === undefined) return;
    onSelectTrack(index);
    onClose?.();
  };

  const getSourceIcon = (source: string) => {
    switch (source) {
      case 'wantlist': return <Heart className="w-3 h-3" />;
      case 'similar': return <ShoppingCart className="w-3 h-3" />;
      default: return <Disc3 className="w-3 h-3" />;
    }
  };

  const clearSearch = useCallback(() => {
    setSearchInput('');
    setSearchQuery('');
  }, []);

  const activePlaylist = userPlaylists.find((p) => p.id === activePlaylistId) || null;
  const openPlaylist = userPlaylists.find((p) => p.id === openPlaylistId) || null;

  // Playlists resolve against the whole library, not the queue — while one is
  // playing the queue IS that playlist, and every other playlist would look
  // empty.
  const library = libraryTracks ?? playlist;
  const libraryById = useMemo(() => new Map(library.map((t) => [t.id, t])), [library]);
  const resolveIds = useCallback(
    (ids: string[]) => ids.map((id) => libraryById.get(id)).filter((t): t is Track => !!t),
    [libraryById],
  );
  const openTracks = useMemo(
    () => (openPlaylist ? resolveIds(openPlaylist.trackIds) : []),
    [openPlaylist, resolveIds],
  );

  // The notice bar: Undo after a removal, a move or a delete; "Open" after a
  // save. It lives inside the sheet on purpose — a toast outside a modal
  // sheet cannot be tapped, and tapping it would dismiss the sheet.
  const showNotice = useCallback((message: string, actionLabel?: string, run?: () => void) => {
    setNotice({ key: Date.now(), message, actionLabel, run });
  }, []);
  const showUndo = useCallback(
    (message: string, undo: () => void) => showNotice(message, 'Undo', undo),
    [showNotice],
  );
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), UNDO_MS);
    return () => window.clearTimeout(id);
  }, [notice]);

  const openEditor = useCallback((id: string) => {
    setTab('playlists');
    setOpenPlaylistId(id);
  }, []);

  const handleCreatePlaylist = (trackIds?: string[]) => {
    if (!onCreatePlaylist) return;
    const name = newPlaylistName.trim();
    if (!name) return;
    const created = onCreatePlaylist(name, trackIds);
    setNewPlaylistName('');
    setSaveOpen(false);
    if (created && trackIds && trackIds.length > 0) {
      showNotice(
        `Saved “${created.name}” · ${trackIds.length} ${trackIds.length === 1 ? 'track' : 'tracks'}`,
        'Open',
        () => openEditor(created.id),
      );
    } else if (created && !trackIds) {
      // Made from the Playlists tab: go straight in to add tracks.
      setOpenPlaylistId(created.id);
    }
  };

  const handleDeletePlaylist = (target: UserPlaylist) => {
    if (!onDeletePlaylist) return;
    const index = userPlaylists.findIndex((p) => p.id === target.id);
    onDeletePlaylist(target.id);
    setOpenPlaylistId(null);
    if (onRestorePlaylist) {
      showUndo(`Deleted “${target.name}”`, () => onRestorePlaylist(target, Math.max(0, index)));
    }
  };

  const titleWrap = renderTitle
    ?? ((children: ReactNode, className: string) => <h2 className={className}>{children}</h2>);

  // The All / Collection / Wantlist switch. Counts come from the library, not
  // the queue, so a source that is switched off still shows how much it holds.
  const sourceCounts = useMemo(() => {
    let collection = 0;
    let wantlist = 0;
    for (const t of library) {
      if (t.source === 'collection') collection++;
      else if (t.source === 'wantlist') wantlist++;
    }
    return { all: collection + wantlist, collection, wantlist };
  }, [library]);
  const sourceMode: 'all' | SourceType =
    !activeSources || activeSources.length !== 1 ? 'all' : activeSources[0];
  const setSourceMode = (mode: 'all' | SourceType) => {
    const wanted: SourceType[] = mode === 'all' ? ['collection', 'wantlist'] : [mode];
    if (onSetSources) { onSetSources(wanted); return; }
    // Fallback for callers that only offer a toggle: switch on before off,
    // because the toggle refuses to leave zero sources active.
    const current = activeSources ?? [];
    for (const src of wanted) if (!current.includes(src)) onToggleSource?.(src);
    for (const src of current) if (!wanted.includes(src)) onToggleSource?.(src);
  };

  // Desktop quick-add: a playlist open in the pane next door.
  const quickAddPlaylist = quickAddPlaylistId
    ? userPlaylists.find((p) => p.id === quickAddPlaylistId) || null
    : null;
  const quickAddIds = useMemo(
    () => new Set(quickAddPlaylist ? quickAddPlaylist.trackIds : []),
    [quickAddPlaylist],
  );

  useEffect(() => {
    onOpenPlaylistChange?.(tab === 'playlists' && openPlaylist ? openPlaylist.id : null);
  }, [onOpenPlaylistChange, tab, openPlaylist]);
  useEffect(() => () => onOpenPlaylistChange?.(null), [onOpenPlaylistChange]);

  /** Drop a dragged track onto a playlist (desktop panes). */
  const dropHandlers = (playlistId: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!hasTrackDragData(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDropActive(playlistId);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(null);
    },
    onDrop: (e: React.DragEvent) => {
      const trackId = getTrackDragData(e);
      setDropActive(null);
      if (!trackId) return;
      e.preventDefault();
      const target = userPlaylists.find((pl) => pl.id === playlistId);
      if (!target || target.trackIds.includes(trackId)) return;
      setNotice(null);
      onAddTrackToPlaylist?.(playlistId, trackId);
      const title = libraryById.get(trackId)?.title;
      showNotice(`Added ${title ? `“${title}”` : 'track'} to ${target.name}`);
    },
  });

  // Callbacks for the editor, stable for as long as the same playlist is open
  // (they read the latest props through `latest`), so memoised rows keep their
  // identity across panel renders. They close over the playlist id, so an Undo
  // still reaches the right playlist after the editor has been left.
  const latest = useRef({
    userPlaylists, onClose, onPlayPlaylist, onRenamePlaylist, onMoveTrackInPlaylist,
    onSetPlaylistTracks, onAddTrackToPlaylist, onRemoveTrackFromPlaylist, handleDeletePlaylist,
  });
  latest.current = {
    userPlaylists, onClose, onPlayPlaylist, onRenamePlaylist, onMoveTrackInPlaylist,
    onSetPlaylistTracks, onAddTrackToPlaylist, onRemoveTrackFromPlaylist, handleDeletePlaylist,
  };
  const editorHandlers = useMemo(() => {
    const id = openPlaylistId ?? '';
    return {
      onBack: () => setOpenPlaylistId(null),
      onPlay: (start?: ContextStart) => { latest.current.onPlayPlaylist?.(id, start); latest.current.onClose?.(); },
      onRename: (name: string) => latest.current.onRenamePlaylist?.(id, name),
      onMove: (trackId: string, beforeId: string | null) =>
        latest.current.onMoveTrackInPlaylist?.(id, trackId, beforeId),
      onSetTracks: (ids: string[]) => latest.current.onSetPlaylistTracks?.(id, ids),
      onAdd: (trackId: string) => {
        // An Undo still on screen holds the track list from before this
        // add; clear it so it cannot be applied over the new track.
        setNotice(null);
        latest.current.onAddTrackToPlaylist?.(id, trackId);
      },
      onRemove: (trackId: string) => latest.current.onRemoveTrackFromPlaylist?.(id, trackId),
      onDelete: () => {
        const target = latest.current.userPlaylists.find((p) => p.id === id);
        if (target) latest.current.handleDeletePlaylist(target);
      },
      readTrackIds: () => latest.current.userPlaylists.find((p) => p.id === id)?.trackIds ?? [],
    };
  }, [openPlaylistId]);

  const pickerOpen = tab === 'queue' && pickerTarget !== null;
  const hasQuery = searchTerms.length > 0 || activeFacetCount > 0;
  const canSave = !!onCreatePlaylist && hasQuery && sortedPlaylist.length > 0;

  return (
    <div className="relative flex flex-col h-full min-h-0 min-w-0 bg-background">
        <div className={`px-4 pb-2 border-b border-border shrink-0 text-left ${isDocked ? 'pt-3' : 'pt-4'}`}>
          {/* Panel title: the UI sans, small, heavy and in the theme colour —
              not the serif display face the global h2 rule would apply. */}
          {titleWrap(
            tab === 'playlists' ? (
              <>
                <ListMusic className="w-4 h-4 text-primary" />
                Playlists
              </>
            ) : activePlaylist ? (
              <>
                <ListMusic className="w-4 h-4 text-primary" />
                <span className="truncate">{activePlaylist.name}</span>
              </>
            ) : (
              <>
                <Music className="w-4 h-4 text-primary" />
                Up Next
              </>
            ),
            'flex items-center gap-2 pr-8 font-sans text-sm font-bold uppercase tracking-[0.14em] text-primary',
          )}
          {/* Track count + user info. Queue stats are meaningless while the
              Playlists tab is open, so they're hidden there rather than
              reporting the queue's numbers under a playlist heading. */}
          <div className="flex items-center gap-3 pt-0.5">
            <p className="text-xs text-muted-foreground">
              {tab === 'playlists'
                ? `${userPlaylists.length} ${userPlaylists.length === 1 ? 'playlist' : 'playlists'}`
                : sortedPlaylist.length !== playlist.length
                ? `${sortedPlaylist.length} of ${playlist.length} tracks`
                : `${playlist.length} tracks`}
              {tab === 'queue' && totalSeconds > 0 && (
                <span className="text-muted-foreground/70"> · {totalRuntime}</span>
              )}
            </p>
            {isDiscogsAuthenticated && discogsUsername && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="text-success">●</span>
                Discogs
              </span>
            )}
            {isUserLoggedIn && userEmail && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <User className="w-3 h-3" />
                {userEmail.split('@')[0]}
              </span>
            )}
          </div>

          {/* Queue / Playlists tabs */}
          <div className="flex gap-1 pt-2">
            {(['queue', 'playlists'] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setPickerTarget(null); }}
                className={`flex-1 h-9 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                  tab === t
                    ? 'bg-primary/15 text-primary'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                {t === 'queue' ? <Music className="w-3 h-3" /> : <ListMusic className="w-3 h-3" />}
                {t === 'queue' ? 'Queue' : `Playlists${userPlaylists.length ? ` (${userPlaylists.length})` : ''}`}
              </button>
            ))}
          </div>
        </div>

        {pickerOpen ? (
          /* ─────────── Facet / sort picker — takes over the panel body ─────────── */
          <FacetPicker
            target={pickerTarget!}
            tracks={playlist}
            searchTerms={searchTerms}
            selections={facetSelections}
            sortBy={sortBy}
            onApply={(facet: FacetKey, values: string[]) => {
              setFacetSelections((prev) => ({ ...prev, [facet]: values }));
              setPickerTarget(null);
            }}
            onSort={(key) => { setSortBy(key); setPickerTarget(null); }}
            onCancel={() => setPickerTarget(null)}
          />
        ) : tab === 'queue' ? (
          <>
            {/* Playing-from banner — the way back out of a user playlist, and
                the way into its editor. */}
            {activePlaylist && (
              <div className="flex items-center gap-1 pl-4 pr-2 border-b border-border/60 shrink-0 text-xs text-muted-foreground">
                <span className="flex-1 min-w-0 truncate">
                  Playing <span className="text-primary">{activePlaylist.name}</span>
                </span>
                <button
                  onClick={() => openEditor(activePlaylist.id)}
                  className="shrink-0 h-10 px-2 flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
                {onExitPlaylist && (
                  <button
                    onClick={onExitPlaylist}
                    className="shrink-0 h-10 px-2 flex items-center gap-1 hover:text-foreground transition-colors"
                  >
                    <ArrowLeft className="w-3 h-3" /> Library
                  </button>
                )}
              </div>
            )}

            {/* Search, then ONE rail of chips. The rail scrolls sideways and
                never wraps; applied filters sit on one more row beneath it. */}
            <div className="px-4 py-2 border-b border-border/60 shrink-0 space-y-2">
              {/* Collection / Wantlist — the first thing in the panel, full
                  width, with counts. Hidden while a playlist is playing: the
                  queue is that playlist then, whatever its tracks' sources. */}
              {showSourceFilter && !activePlaylist && (
                <div role="group" aria-label="Show tracks from" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-muted/50">
                  {([
                    ['all', 'All', sourceCounts.all],
                    ['collection', '◎ Collection', sourceCounts.collection],
                    ['wantlist', '♡ Wantlist', sourceCounts.wantlist],
                  ] as const).map(([mode, label, count]) => {
                    const active = sourceMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSourceMode(mode)}
                        className={`h-10 rounded-lg flex flex-col items-center justify-center leading-none transition-colors ${
                          active
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <span className="text-xs font-semibold">{label}</span>
                        <span className={`text-[10px] tabular-nums pt-0.5 ${active ? 'opacity-80' : 'opacity-60'}`}>
                          {count.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 h-10">
                <Search className="w-4 h-4 text-muted-foreground shrink-0" />
                <input
                  type="text"
                  inputMode="search"
                  placeholder="Title, artist, album, label, year…"
                  value={searchInput}
                  onChange={e => setSearchInput(e.target.value)}
                  className="bg-transparent text-sm flex-1 outline-none text-foreground placeholder:text-muted-foreground min-w-0"
                />
                {searchInput && (
                  <button
                    onClick={clearSearch}
                    aria-label="Clear search"
                    className="shrink-0 w-8 h-8 -mr-2 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <FacetRail
                selections={facetSelections}
                availableFacets={availableFacets}
                sortBy={sortBy}
                onOpen={setPickerTarget}
                onRemoveValue={(facet, value) =>
                  setFacetSelections((prev) => ({ ...prev, [facet]: prev[facet].filter((v) => v !== value) }))
                }
                onClearAll={() => setFacetSelections(EMPTY_FACETS)}
                appliedEnd={canSave && !saveOpen ? (
                  <button
                    type="button"
                    onClick={() => setSaveOpen(true)}
                    className="shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded-full text-xs border border-dashed border-border text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Plus className="w-3 h-3" /> Save {sortedPlaylist.length} as playlist
                  </button>
                ) : undefined}
              />

              {/* Save the current view as a playlist — turns a dug-out filter
                  result into something permanent. Only appears when asked for. */}
              {canSave && saveOpen && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleCreatePlaylist(sortedPlaylist.map(t => t.id)); }}
                    placeholder={`Name these ${sortedPlaylist.length} tracks…`}
                    aria-label="New playlist name"
                    className="flex-1 min-w-0 h-9 bg-muted/50 rounded-lg px-3 text-sm outline-none placeholder:text-muted-foreground/70"
                  />
                  <button
                    onClick={() => handleCreatePlaylist(sortedPlaylist.map(t => t.id))}
                    disabled={!newPlaylistName.trim()}
                    className="shrink-0 h-9 px-3 rounded-lg text-xs font-medium bg-primary text-primary-foreground disabled:opacity-40 transition-opacity"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => { setSaveOpen(false); setNewPlaylistName(''); }}
                    aria-label="Cancel saving"
                    className="shrink-0 w-9 h-9 flex items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Virtualized track list */}
            <div
              ref={setScrollEl}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {sortedPlaylist.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 px-6 text-center">
                  <Search className="w-5 h-5 text-muted-foreground/50" />
                  <p className="text-xs text-muted-foreground">
                    {playlist.length === 0 ? 'No tracks loaded yet' : 'Nothing matches those filters'}
                  </p>
                  {(searchQuery || activeFacetCount > 0) && (
                    <button
                      onClick={() => { clearSearch(); setFacetSelections(EMPTY_FACETS); }}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Clear search &amp; filters
                    </button>
                  )}
                </div>
              ) : (
                <div
                  className={isTight ? 'py-1' : 'py-2'}
                  style={{ height: rowVirtualizer.getTotalSize(), position: 'relative' }}
                >
                  {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                    const track = sortedPlaylist[virtualRow.index];
                    if (!track) return null;
                    const index = indexById.get(track.id) ?? -1;
                    const isNonWorking = track.workingStatus === 'non_working';
                    const isPending = !track.youtubeId && track.workingStatus !== 'working' && !isNonWorking;
                    const opacityClass = isNonWorking ? 'opacity-50' : isPending ? 'opacity-75' : '';
                    const coverSize = isTight ? 'w-8 h-8' : 'w-10 h-10';
                    const entryPadding = isTight ? 'py-1.5' : 'py-2.5';
                    const isCurrent = index === currentIndex;

                    return (
                      <div
                        key={virtualRow.key}
                        ref={rowVirtualizer.measureElement}
                        data-index={virtualRow.index}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualRow.start}px)`,
                        }}
                      >
                        <div
                          draggable={isDocked || undefined}
                          onDragStart={isDocked ? (e) => setTrackDragData(e, track.id) : undefined}
                          className={`w-full flex items-center gap-2.5 pl-4 pr-2 ${entryPadding} transition-colors ${
                            isCurrent
                              ? 'bg-primary/10 border-l-2 border-primary'
                              : isNonWorking
                              ? ''
                              : 'hover:bg-muted/50'
                          } ${opacityClass}`}
                        >
                          <button
                            onClick={() => handleTrackClick(track)}
                            disabled={isNonWorking}
                            className={`flex items-center gap-2.5 flex-1 min-w-0 text-left ${
                              isNonWorking ? 'cursor-not-allowed select-none' : 'cursor-pointer'
                            }`}
                          >
                            {/* Track number / playing indicator */}
                            <div className="w-5 text-center shrink-0">
                              {isCurrent ? (
                                <span className="text-primary text-base">•</span>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">{index + 1}</span>
                              )}
                            </div>

                            {/* Cover */}
                            <div className={`${coverSize} rounded overflow-hidden bg-muted shrink-0 relative`}>
                              {track.coverUrl && track.coverUrl !== '/placeholder.svg' && !track.coverUrl.includes('placeholder') ? (
                                <img
                                  src={track.coverUrl}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover"
                                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                />
                              ) : (
                                <div className="absolute inset-0 flex items-center justify-center text-xs bg-gradient-to-br from-primary/20 to-accent/20">
                                  🎵
                                </div>
                              )}
                              {isNonWorking && (
                                <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-background/80 rounded-tl flex items-center justify-center">
                                  <Ban className="w-2 h-2 text-muted-foreground" />
                                </div>
                              )}
                            </div>

                            {/* Track info */}
                            <div className="flex-1 min-w-0">
                              <p className={`${isTight ? 'text-xs' : 'text-sm'} truncate leading-tight ${isCurrent ? 'text-primary font-medium' : 'text-foreground'}`}>
                                {track.title}
                              </p>
                              <p className={`${isTight ? 'text-[10px]' : 'text-xs'} text-muted-foreground truncate leading-tight`}>{track.artist}</p>
                            </div>
                          </button>

                          {/* Phase B1 — wantlist lowest-price badge */}
                          {track.source === 'wantlist' && track.discogsReleaseId ? (() => {
                            const stats = getPriceForRelease(track.discogsReleaseId);
                            return stats && stats.lowestPrice != null ? (
                              <span className="text-[9px] font-mono text-success shrink-0" title={`${stats.numForSale} for sale`}>
                                {stats.currency === 'USD' ? '$' : `${stats.currency} `}
                                {stats.lowestPrice.toFixed(stats.lowestPrice >= 100 ? 0 : 2)}
                              </span>
                            ) : null;
                          })() : null}

                          {/* Source indicator */}
                          <div className="text-muted-foreground shrink-0">
                            {getSourceIcon(track.source)}
                          </div>

                          {rowActions?.(track)}

                          {/* Add to a playlist. With a playlist open in the
                              pane next door (desktop) the + adds straight to
                              it; otherwise it opens the inline picker. Editing
                              the playing playlist happens in its editor. */}
                          {onAddTrackToPlaylist && quickAddPlaylist ? (
                            <button
                              onClick={() => {
                                if (quickAddIds.has(track.id)) return;
                                onAddTrackToPlaylist(quickAddPlaylist.id, track.id);
                              }}
                              disabled={quickAddIds.has(track.id)}
                              aria-label={
                                quickAddIds.has(track.id)
                                  ? `${track.title} is in ${quickAddPlaylist.name}`
                                  : `Add ${track.title} to ${quickAddPlaylist.name}`
                              }
                              title={quickAddIds.has(track.id) ? `In ${quickAddPlaylist.name}` : `Add to ${quickAddPlaylist.name}`}
                              className={`shrink-0 w-9 h-9 -mr-1 flex items-center justify-center transition-colors ${
                                quickAddIds.has(track.id) ? 'text-primary' : 'text-muted-foreground/60 hover:text-primary'
                              }`}
                            >
                              {quickAddIds.has(track.id) ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                            </button>
                          ) : onAddTrackToPlaylist ? (
                            <button
                              onClick={() => setAddingTrackId(addingTrackId === track.id ? null : track.id)}
                              aria-label={`Add ${track.title} to a playlist`}
                              aria-expanded={addingTrackId === track.id}
                              className={`shrink-0 w-9 h-9 -mr-1 flex items-center justify-center transition-colors ${
                                addingTrackId === track.id ? 'text-primary' : 'text-muted-foreground/60 hover:text-foreground'
                              }`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>

                        {/* Inline playlist picker for this row */}
                        {addingTrackId === track.id && onAddTrackToPlaylist && (
                          <div className="mx-4 mb-2 rounded-lg border border-border bg-popover p-2 space-y-1">
                            {userPlaylists.length === 0 && (
                              <p className="text-[10px] text-muted-foreground px-1 pb-1">
                                No playlists yet — name one below.
                              </p>
                            )}
                            {userPlaylists.map((p) => {
                              const already = p.trackIds.includes(track.id);
                              return (
                                <button
                                  key={p.id}
                                  disabled={already}
                                  onClick={() => {
                                    onAddTrackToPlaylist(p.id, track.id);
                                    setAddingTrackId(null);
                                  }}
                                  className="w-full flex items-center justify-between gap-2 px-2 min-h-[36px] rounded text-xs hover:bg-muted/60 disabled:opacity-50 transition-colors"
                                >
                                  <span className="truncate">{p.name}</span>
                                  {already
                                    ? <Check className="w-3 h-3 text-success shrink-0" />
                                    : <Plus className="w-3 h-3 text-muted-foreground shrink-0" />}
                                </button>
                              );
                            })}
                            {onCreatePlaylist && (
                              <div className="flex items-center gap-1.5 pt-1 border-t border-border/60">
                                <input
                                  type="text"
                                  value={newPlaylistName}
                                  onChange={(e) => setNewPlaylistName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && newPlaylistName.trim()) {
                                      onCreatePlaylist(newPlaylistName.trim(), [track.id]);
                                      setNewPlaylistName('');
                                      setAddingTrackId(null);
                                    }
                                  }}
                                  placeholder="New playlist…"
                                  className="flex-1 min-w-0 h-9 bg-muted/50 rounded px-2 text-xs outline-none"
                                />
                                <button
                                  onClick={() => {
                                    if (!newPlaylistName.trim()) return;
                                    onCreatePlaylist(newPlaylistName.trim(), [track.id]);
                                    setNewPlaylistName('');
                                    setAddingTrackId(null);
                                  }}
                                  disabled={!newPlaylistName.trim()}
                                  className="shrink-0 h-9 px-3 rounded text-xs bg-primary/15 text-primary disabled:opacity-40"
                                >
                                  Add
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Thin partial-width divider in tight mode */}
                        {isTight && virtualRow.index < sortedPlaylist.length - 1 && (
                          <div className="mx-[52px] border-t border-border/10" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : openPlaylist ? (
          /* ─────────── One playlist: listen / edit ─────────── */
          <div
            className={`flex flex-col flex-1 min-h-0 ${
              dropActive === openPlaylist.id ? 'outline outline-2 -outline-offset-2 outline-primary' : ''
            }`}
            {...(isDocked ? dropHandlers(openPlaylist.id) : {})}
          >
          <PlaylistEditor
            key={openPlaylist.id}
            playlist={openPlaylist}
            tracks={openTracks}
            library={library}
            isActive={openPlaylist.id === activePlaylistId}
            currentTrackId={playlist[currentIndex]?.id ?? null}
            isTight={isTight}
            onBack={editorHandlers.onBack}
            onPlay={editorHandlers.onPlay}
            onRename={editorHandlers.onRename}
            onMove={editorHandlers.onMove}
            onSetTracks={editorHandlers.onSetTracks}
            onAdd={editorHandlers.onAdd}
            onRemove={editorHandlers.onRemove}
            onDelete={editorHandlers.onDelete}
            readTrackIds={editorHandlers.readTrackIds}
            showUndo={showUndo}
            libraryLoading={libraryLoading}
          />
          </div>
        ) : (
          /* ─────────── Playlists tab: the list ─────────── */
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
            <div className="p-4 space-y-3">
              {playlistsStorageError && (
                <p role="alert" className="text-[11px] leading-snug text-destructive bg-destructive/10 rounded-md px-3 py-2">
                  Playlists could not be saved on this device (storage is full or blocked). They will be lost when you close the tab.
                </p>
              )}
              {onCreatePlaylist && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleCreatePlaylist(); }}
                    placeholder="New playlist name…"
                    aria-label="New playlist name"
                    className="flex-1 min-w-0 h-11 bg-muted/50 rounded-lg px-3 text-sm outline-none placeholder:text-muted-foreground"
                  />
                  <button
                    onClick={() => handleCreatePlaylist()}
                    disabled={!newPlaylistName.trim()}
                    className="shrink-0 h-11 px-3 rounded-lg text-xs font-medium bg-primary/15 text-primary disabled:opacity-40 transition-opacity flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create
                  </button>
                </div>
              )}

              {userPlaylists.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                  <ListMusic className="w-6 h-6 text-muted-foreground/40" />
                  <p className="text-xs text-muted-foreground">No playlists yet</p>
                  <p className="text-[11px] text-muted-foreground/70 max-w-[220px] leading-snug">
                    Name one above, then add tracks from your library — or filter the queue and save the results in one tap.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {userPlaylists.map((p) => {
                    const isActive = p.id === activePlaylistId;
                    const resolved = resolveIds(p.trackIds);
                    const seconds = resolved.reduce((sum, t) => sum + (t.duration || 0), 0);
                    return (
                      <div
                        key={p.id}
                        {...(isDocked ? dropHandlers(p.id) : {})}
                        className={`flex items-center rounded-lg border transition-colors ${
                          dropActive === p.id
                            ? 'border-primary bg-primary/20'
                            : isActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30'
                        }`}
                      >
                        <button
                          onClick={() => { onPlayPlaylist?.(p.id); onClose?.(); }}
                          disabled={resolved.length === 0}
                          aria-label={`Play ${p.name} in order`}
                          className="shrink-0 w-11 h-12 flex items-center justify-center disabled:opacity-40"
                        >
                          <Play className={`w-4 h-4 ${isActive ? 'text-primary' : 'text-muted-foreground'}`} />
                        </button>
                        <button
                          onClick={() => setOpenPlaylistId(p.id)}
                          className="flex items-center gap-2 flex-1 min-w-0 h-12 pr-2 text-left"
                        >
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm truncate leading-tight ${isActive ? 'text-primary font-medium' : 'text-foreground'}`}>
                              {p.name}
                            </p>
                            <p className="text-[10px] text-muted-foreground leading-tight pt-0.5">
                              {resolved.length} {resolved.length === 1 ? 'track' : 'tracks'}
                              {seconds > 0 && ` · ${formatRuntime(seconds)}`}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Notice bar — Undo / Open. Overlays the bottom of the list rather
            than pushing the layout, so nothing shifts under the thumb. */}
        {notice && (
          <div
            key={notice.key}
            role="status"
            aria-live="polite"
            className="absolute left-3 right-3 z-20 flex items-center gap-2 rounded-lg bg-foreground text-background pl-3 pr-1 shadow-lg animate-in fade-in slide-in-from-bottom-2"
            style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}
          >
            <span className="flex-1 min-w-0 truncate text-xs py-3">{notice.message}</span>
            {notice.actionLabel && notice.run && (
              <button
                onClick={() => { notice.run?.(); setNotice(null); }}
                className="shrink-0 h-10 px-3 text-xs font-semibold underline underline-offset-2"
              >
                {notice.actionLabel}
              </button>
            )}
            <button
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
              className="shrink-0 w-9 h-10 flex items-center justify-center opacity-70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
    </div>
  );
});
