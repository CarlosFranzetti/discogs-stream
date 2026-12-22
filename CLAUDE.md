# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Discogs Vinyl Collection Streamer - A web app that streams your Discogs vinyl collection using YouTube as the playback provider. Users can import their collection/wantlist via CSV (no login required), connect a Discogs account via Settings, or try a session-only electro/techno demo crate. Tracks are resolved through a failsafe search chain (yt-dlp → YouTube scrape → Invidious → Piped → YouTube API) and metadata is persisted to a Supabase database for instant loads on return visits. Playback uses two engines: the YouTube iframe plays immediately and a direct `<audio>` engine takes over when a stream resolves (direct audio does not engage in production: every public Invidious/Piped instance fails; see `memorystate.md`). The Bandcamp embed component was removed as dead code; its edge functions and the `bandcampEmbedSrc` data field remain, with no UI.

**Where project docs live**: `memorystate.md` = current state and deployment facts (read first); `FUTURE.md` = backlog, decisions, roadmap, ideas; `docs/HISTORY.md` = append-only engineering log; `PRD.md` = product requirements; `docs/CODEBASE-FUNCTIONS.md` = function reference.

**Before researching anything** (third-party services, limits, terms, browser behaviour): read `docs/research/INDEX.md`. It lists every question already looked up, the answer, and the date to re-check it. New research goes in `docs/research/<date>/<topic>.md` in the format set by `docs/research/README.md`, with a row added to the index in the same session.

## Development Commands

```bash
# Install dependencies
npm i

# Start development server (localhost:8080)
npm run dev

# Build for production
npm run build

# Build for development mode
npm run build:dev

# Run linter
npm run lint

# Run all tests
npm test

# Preview production build
npm run preview
```

## Architecture Overview

### Core Data Flow

1. **Authentication**: OAuth1 flow with Discogs via Supabase edge function (`discogs-auth`). OAuth is accessed through the Settings panel (gear icon) only — not the title screen.
2. **Collection Fetching**: Discogs API calls proxied through Supabase edge function (`discogs-api`) to avoid CORS and maintain credentials. CSV import is the primary path — no OAuth required.
3. **Media Resolution**: Multi-tier resolution system for finding playback sources:
   - First: Check Supabase database for saved track-to-media mappings (`track-media` edge function)
   - Second: Extract YouTube video IDs from Discogs release `videos` field (quota-free)
   - Third: `youtube-search` edge function → yt-dlp → YouTube results-page scrape (quota-free, no third-party dependency; expected primary tier in production) → Invidious → Piped → Official YouTube API (strictly last — the only tier that burns quota)
4. **Playback**: dual engine in `MobilePlayer`. The YouTube IFrame Player API (`YouTubePlayer.tsx`, youtube-nocookie iframe) plays immediately. In parallel `useDirectAudio` asks `invidious-audio` and `yt-dlp-audio` for a direct stream (9s client race; disabled for the session after 3 consecutive failures). If one resolves, `DirectAudioPlayer.tsx` (an `<audio>` element) takes over at the elapsed position; if the direct stream fails mid-track the iframe resumes at the elapsed position. In production today the direct stream never resolves (`invidious-audio` returns 502, `yt-dlp-audio` returns 501), so the iframe is the only engine that plays and the probe switches itself off after three failures. The pitch fader (`usePitch`) only works on the direct engine because YouTube's `setPlaybackRate` snaps to its fixed rate set, so it is inactive in production. `useMediaSession` provides lock-screen metadata and transport.

### Rules that always apply

- **Never interrupt the music.** The current track is anchored by id during render in `usePlayer`; do not set the index and the playlist separately, and do not remount a player element.
- **All Discogs lookups go through `src/lib/discogsPublic.ts`** (one prioritised, rate-limited queue). Never call the `discogs-public` function directly.
- **A failed cloud save is reported, not swallowed.** `upsertTracks` throws when rows are lost; handle it.
- **Edge functions deploy by name, through CI, on a merge to main.** `main` is the release branch: never push or merge to it unless the owner has said so in the conversation.
- **The library can be thousands of tracks.** No per-row O(n) work, no whole-library writes for one changed row, no unmemoised props into the memoised `PlaylistPanel`.
- **Check UI changes in a browser** at phone and desktop sizes (`browser-check` skill). Audio never plays from the cloud sandbox; say so instead of reporting playback as verified.

### Detailed guidance lives in `.claude/rules/`

These files load by themselves when you read or edit a matching file. Read the one for an area before changing it, and keep it current when the area changes.

| Area | Rule file | Loads for |
|---|---|---|
| Player state, playback engines, media resolution, background verifier, shortcuts | `.claude/rules/player.md` | `usePlayer`, `MobilePlayer`, the player components and playback hooks |
| CSV import, account sync, track expansion, cover art, request queue, cloud cache, demo crate, track ids | `.claude/rules/discogs-loading.md` | the Discogs / CSV / cache hooks, `src/services`, `src/lib/discogsPublic.ts`, `MobilePlayer` |
| Queue, search and filters, virtualized list, user playlists and editor | `.claude/rules/playlist-panel.md` | `src/components/playlist`, `MobilePlaylistSheet`, `useUserPlaylists`, `src/lib/facets.ts` |
| Desktop workspace (Crate mode) and the two-deck mixer | `.claude/rules/desktop-decks.md` | `src/components/desktop`, `src/components/decks`, `src/lib/mixer.ts` |
| Edge functions, database tables, deploy workflow | `.claude/rules/edge-functions.md` | `supabase/`, `.github/workflows/` |
| Security headers (CSP), themes, global CSS, static pages | `.claude/rules/app-shell.md` | `vercel.json`, `index.html`, `src/index.css`, `useTheme`, `SettingsDialog` |

Project automation: `.claude/settings.json` (guard hooks; self-test `node .claude/hooks/test-guards.mjs`), `.claude/skills/` (`browser-check`, `prod-check`, `wrap-up`), `.claude/agents/` (`researcher`, `docs-keeper`, `mobile-ux-auditor`, `code-reviewer`, `security-reviewer`).

### Project Structure

```
src/
├── components/          # React components
│   ├── ui/             # shadcn-ui components (auto-generated)
│   ├── MobilePlayer.tsx # The player (route /) — top-level orchestrator
│   ├── MobilePlaylistSheet.tsx # Thin Radix sheet around PlaylistPanel (phone)
│   ├── desktop/
│   │   └── DesktopWorkspace.tsx # Crate mode (1-3 docked panel views) and Decks mode, at 1024px and wider
│   ├── decks/          # Decks mode: DecksView, DeckPanel, DeckControls, Platter, Mixer, useDeck, deckLogic (pure logic)
│   ├── playlist/       # Playlist panel pieces
│   │   ├── PlaylistPanel.tsx  # Virtualized panel: Queue/Playlists tabs, search, source switch, facet rail, retry UX (variant sheet | docked)
│   │   ├── FacetRail.tsx      # One-row chip rail + applied-filter chips
│   │   ├── FacetPicker.tsx    # Per-facet / sort picker that replaces the panel body
│   │   ├── PlaylistEditor.tsx # Listen/Edit view of one playlist (reorder, move, undo)
│   │   └── AddTracksPicker.tsx # Virtualized, searchable add-from-library list
│   ├── DirectAudioPlayer.tsx   # <audio> engine that takes over from the iframe
│   ├── MobileTitleScreen.tsx   # Title/import screen (CSV upload, Start Listening)
│   ├── SettingsDialog.tsx      # Settings panel (themes, CSV import/export, Discogs OAuth)
│   └── YouTubePlayer.tsx # YouTube IFrame wrapper (only playback surface)
├── pages/              # Route components
│   ├── Auth.tsx        # Discogs OAuth login
│   ├── Library.tsx     # Desktop player view (/library)
│   └── Index.tsx       # Landing page → MobilePlayer (/)
│   # /links is NOT a React route: vercel.json rewrites it to public/links.html
├── hooks/              # Custom React hooks
│   ├── useDiscogsAuth.ts        # OAuth flow management
│   ├── useDiscogsData.ts        # Collection/wantlist fetching
│   ├── useDiscogsSync.ts        # Diff-sync orchestration (auto-sync gating, progress)
│   ├── useTrackMediaResolver.ts # Media source resolution
│   ├── useDirectAudio.ts        # Asks invidious-audio + yt-dlp-audio for a direct stream URL
│   ├── useMediaSession.ts       # Lock-screen metadata/artwork + transport handlers
│   ├── useWantlistPrices.ts     # Marketplace price lookups for wantlist rows (low priority on the discogsPublic queue, shared price cache)
│   ├── useUserPlaylists.ts      # localStorage playlists of track ids
│   ├── usePlayer.ts             # Player state + shuffle/sequential/ordered-context logic
│   ├── useAudioController.ts    # Unified volume/mute across YT player + HTML5 audio
│   ├── useBackgroundVerifier.ts # Background media resolution with priority queue
│   ├── useTrackCache.ts         # Supabase discogs_track_cache CRUD
│   ├── useYouTubeSearch.ts      # YouTube API search (+ yt-dlp/Invidious chain)
│   ├── useCoverArtScraper.ts    # Cover art scraping + DB cache
│   ├── useCSVCollection.ts      # CSV import state management
│   ├── useCsvTrackExpander.ts   # Expands CSV rows into tracks via discogs-public
│   ├── useTrackPreferences.ts   # Like/dislike persistence
│   ├── useKeyboardShortcuts.ts  # Desktop keyboard controls
│   ├── useIsDesktop.ts          # Exact 1024px breakpoint (same as Tailwind lg:) for the desktop workspace
│   ├── useSettings.ts           # localStorage app settings + change event
│   ├── useTheme.ts              # Theme switching (see Theme Classes gotcha)
│   └── useAuth.ts               # Supabase auth session state
├── services/
│   └── discogsSync.ts  # OAuth diff-sync engine (soft-delete, incremental upserts)
├── lib/                # Utilities
│   ├── discogs.ts      # Discogs data parsing
│   ├── csvParser.ts    # Discogs CSV parsing
│   ├── discogsPublic.ts # Prioritised request queue for every discogs-public call
│   ├── csvExport.ts    # CSV export (escapes quotes and leading formula characters)
│   ├── dnd.ts          # Drag-and-drop payload helpers (MIME application/x-discogs-track)
│   ├── mixer.ts        # Crossfader curves, platter angle, clock (Decks)
│   ├── youtubeApi.ts   # Shared YouTube IFrame API loader
│   ├── facets.ts       # Pure search/facet/sort/runtime logic for the playlist panel
│   ├── youtube.ts      # YouTube URL extraction
│   └── utils.ts        # cn() helper
├── types/              # TypeScript types
│   ├── track.ts        # Track interface (includes workingStatus, discogsTrackPosition)
│   └── youtube.d.ts    # YouTube IFrame API types
├── data/               # Static/mock data
│   ├── mockTracks.ts   # Development mock data + shuffleTracks()
│   ├── demoCrate.ts    # Session-only electro/techno demo crate (isDemoTrack)
│   └── discogsCache.ts # Discogs API caching utilities
├── test/
│   └── setup.ts        # Vitest setup file
└── integrations/
    └── supabase/       # Supabase client setup
public/
└── links.html          # Static link-in-bio page, served at /links via a vercel.json rewrite
```

### Environment Variables

Required in `.env` (git-ignored; both are public client values, and `.claude/skills/browser-check/ensure-env.sh` writes them for a local dev server):
- `VITE_SUPABASE_URL` - Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` - Supabase anon key

Edge-function variables are listed in `.claude/rules/edge-functions.md`.

## Testing

Tests use Vitest + jsdom (`globals: true`, setup in `src/test/setup.ts`). 20 test files (251 tests on the branch): `src/hooks/` (`useYouTubeSearch`, `usePlayer`, `useUserPlaylists`, `useTrackCache`, `useBackgroundVerifier`, `useCSVCollection`, `useCsvTrackExpander`, `useIsDesktop`), `src/lib/` (`csvParser`, `csvExport`, `facets`, `discogsPublic`, `mixer`, `youtubeApi`), `src/services/discogsSync.test.ts`, `src/components/` (`YouTubePlayer`, `MobileSeekControls`, `playlist/PlaylistPanel`, `decks/deckLogic`, `decks/useDeck`)

Run specific test file:
```bash
npm test -- useYouTubeSearch.test.ts
```

## Deployment

Configured for Vercel deployment via `vercel.json`:
- SPA rewrites to `/index.html`
- Aggressive caching for `/assets/*` (immutable)
- Security headers (CSP, HSTS, X-Frame-Options, etc.)

Check the Vercel target and commit after merging main. Edge functions deploy through `.github/workflows/deploy-edge-functions.yml`, always by name (verify_jwt rule and other deployment gotchas: `memorystate.md`, "Deployment facts that bite").

Manual deploy with Vercel CLI:
```bash
vercel --prod --yes
```
