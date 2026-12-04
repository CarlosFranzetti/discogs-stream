---
paths:
  - "src/components/desktop/**"
  - "src/components/decks/**"
  - "src/lib/{mixer,youtubeApi,dnd}.ts"
  - "src/lib/mixer.test.ts"
  - "src/hooks/useIsDesktop.ts"
  - "src/hooks/useIsDesktop.test.ts"
  - "src/lib/youtubeApi.test.ts"
---

# Desktop workspace and decks

Loaded when working on the 1024px-and-wider layout or the two-deck mixer. Audible playback cannot be tested from the cloud sandbox (YouTube answers "Video unavailable"); say so in any report. Research on what the decks can and cannot do: `docs/research/INDEX.md`.

**Desktop Workspace** (`src/components/desktop/DesktopWorkspace.tsx`, `useIsDesktop`):
- `useIsDesktop` is the exact 1024px breakpoint, the same as Tailwind `lg:`, so the hook and the CSS cannot disagree about which layout is showing. Crossing it only shows or hides the workspace; it never unmounts a loaded deck
- At 1024px and wider the player sits in a 420px column on the left and the workspace fills the rest. `src/index.css` lifts the 480px `#root` cap with `#root:has([data-desktop-workspace])`; every other screen (title screen, Settings) keeps the phone-width column. The header menu button and the `P` key hide/show the workspace on desktop and open the sheet on the phone
- `PlaylistPanel` (`variant: 'sheet' | 'docked'`, `initialTab`, `renderTitle`, `quickAddPlaylistId`, `onOpenPlaylistChange`, `rowActions`, `onSetSources`) is memoised and shared: `MobilePlaylistSheet` is a thin Radix sheet around it, and `MobilePlayer` builds one memoised `panelProps` object for the sheet and every docked view
- Crate mode: one to three views side by side (count in localStorage `discogs_stream_desktop_panes_v1`; default 2, or 3 at 1500px and wider); the first view starts on the Queue, the others on Playlists. Drag a row onto a playlist row or an open playlist editor (`src/lib/dnd.ts`, MIME `application/x-discogs-track`, payload is the track id), or open a playlist in one view and use the + in another view to add straight to it

**Decks** (`src/components/decks/`: `DecksView`, `DeckPanel`, `DeckControls`, `Platter`, `Mixer`, `useDeck`; `src/lib/mixer.ts`, `src/lib/youtubeApi.ts`):
- Desktop-only mode of the workspace. Decks stay mounted once opened: Crate <-> Decks, the header menu button and a window narrower than 1024px only hide them (`DesktopWorkspace` props `hidden`, `onDecksEngagedChange`). `MobilePlayer` keeps the workspace mounted while a deck has a track and shows a "Decks live" button to get back. Checked in headless Chromium (same iframe element and loaded track after hiding and a resize to 900px); not audibly
- Two decks, each with its own hidden YouTube player (iframe engine only; there is no `<audio>` deck). Load with the A / B buttons on library rows, by clicking a row (first free deck) or by dragging a row onto a deck
- The mixer is a volume mixer: channel faders, master, crossfader with Smooth (constant power) and Cut curves (`mixer.ts`). The pitch fader is drawn but locked because pitch needs the direct engine, which does not work in production
- Platter turns at 33⅓ rpm; click-drag on the top scrubs (seeks on release), two-finger scroll on the rim nudges by small seeks. Hotkeys Q / P play and A / L cue match physical keys (`e.code`), work while a fader has focus, and do not repeat. CUE is CDJ style: paused sets the cue, playing returns to the cue and pauses, holding previews; Play during a hold latches (keeps playing after release). CUE does nothing while a deck is loading and does not store the end of a finished track. A deck counts as live from the Play press (4 s allowance if the player never answers), so a load cannot land between the press and the sound. Deck length comes from the player. Pure logic is in `deckLogic.ts` (tests: `deckLogic.test.ts`, `useDeck.test.ts`)
- Loading, dropping onto or ejecting a PLAYING deck is refused with a message on that deck
- `loadYouTubeApi` rejects on a script error or after 10 s and can be retried; a deck whose player cannot start shows an error with Retry
- An unplayable video (embedding disabled, removed) makes a deck try up to two other uploads (cached alternate, then a forced re-search) before showing an error
- Entering Decks pauses the single player, hides its column and turns its transport keys off. Deck state is kept when leaving Decks (the decks are hidden, not unmounted). Open: cheaper deck polling, scrub target design, mark non-working from a deck, master double-click should reset to 100% (`FUTURE.md` G11 to G14). Returning to the title screen still unmounts the decks, and its dialog says they will stop (G15)
