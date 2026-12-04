---
paths:
  - "src/components/desktop/**"
  - "src/components/decks/**"
  - "src/lib/{mixer,youtubeApi,dnd}.ts"
  - "src/lib/mixer.test.ts"
  - "src/hooks/useIsDesktop.ts"
---

# Desktop workspace and decks

Loaded when working on the 1024px-and-wider layout or the two-deck mixer. Audible playback cannot be tested from the cloud sandbox (YouTube answers "Video unavailable"); say so in any report. Research on what the decks can and cannot do: `docs/research/INDEX.md`.

**Desktop Workspace** (`src/components/desktop/DesktopWorkspace.tsx`, `useIsDesktop`):
- At 1024px and wider the player sits in a 420px column on the left and the workspace fills the rest. `src/index.css` lifts the 480px `#root` cap with `#root:has([data-desktop-workspace])`; every other screen (title screen, Settings) keeps the phone-width column. The header menu button and the `P` key hide/show the workspace on desktop and open the sheet on the phone
- `PlaylistPanel` (`variant: 'sheet' | 'docked'`, `initialTab`, `renderTitle`, `quickAddPlaylistId`, `onOpenPlaylistChange`, `rowActions`, `onSetSources`) is memoised and shared: `MobilePlaylistSheet` is a thin Radix sheet around it, and `MobilePlayer` builds one memoised `panelProps` object for the sheet and every docked view
- Crate mode: one to three views side by side (count in localStorage `discogs_stream_desktop_panes_v1`; default 2, or 3 at 1500px and wider); the first view starts on the Queue, the others on Playlists. Drag a row onto a playlist row or an open playlist editor (`src/lib/dnd.ts`, MIME `application/x-discogs-track`, payload is the track id), or open a playlist in one view and use the + in another view to add straight to it

**Decks** (`src/components/decks/`: `DecksView`, `DeckPanel`, `DeckControls`, `Platter`, `Mixer`, `useDeck`; `src/lib/mixer.ts`, `src/lib/youtubeApi.ts`):
- Desktop-only mode of the workspace. Two decks, each with its own hidden YouTube player (iframe engine only; there is no `<audio>` deck). Load with the A / B buttons on library rows, by clicking a row (first free deck) or by dragging a row onto a deck
- The mixer is a volume mixer: channel faders, master, crossfader with Smooth (constant power) and Cut curves (`mixer.ts`). The pitch fader is drawn but locked because pitch needs the direct engine, which does not work in production
- Platter turns at 33⅓ rpm; click-drag on the top scrubs (seeks on release), two-finger scroll on the rim nudges by small seeks. Keys Q / P play, A / L cue
- An unplayable video (embedding disabled, removed) makes a deck try up to two other uploads (cached alternate, then a forced re-search) before showing an error
- Entering Decks pauses the single player, hides its column and turns its transport keys off. Deck state is lost when leaving Decks mode
