# FUTURE — Discogs Stream

Everything forward-looking. Current state is in `memorystate.md`; finished work is in `docs/HISTORY.md`. Move an item to HISTORY (as part of a dated entry) when it ships.

## Now

Mobile UX audit backlog (tracked in the roadmap as Phase F). A read-only audit found these; only M1 is fixed.

### HIGH
- [ ] H1 Settings dialog cannot scroll and can become unclosable on small phones: needs a max-height and inner scroll. `src/components/SettingsDialog.tsx`, `src/components/ui/dialog.tsx`
- [ ] H2 Player uses `h-screen` (100vh) and `main` is `overflow-hidden`, so on iPhone SE and in landscape the bottom controls are clipped. Use `h-dvh` with a vh fallback and let `main` scroll. `src/components/MobilePlayer.tsx`

### MEDIUM
- [x] M1 (fixed 2026-11-21) Title screen is `h-screen overflow-hidden` with no scroll child; rows fall below the fold on small phones. `src/components/MobileTitleScreen.tsx`
- [ ] M2 No `overscroll-behavior` on html/body: page bounce and pull-to-refresh can reload the page and kill playback. `src/index.css`
- [ ] M3 Tap targets well under 40px: transport row (20-28px), header menu button (28px, no aria-label), dialog close (16px), settings pills and buttons, title-screen clear-CSV X (12px). `MobileTransportControls.tsx`, `MobilePlayer.tsx`, `ui/dialog.tsx`, `SettingsDialog.tsx`, `MobileTitleScreen.tsx`
  - Note 2026-11-21: the playlist panel's own tap targets were enlarged (36-44px) in the second pass, so that part is addressed. The transport row, header menu button, dialog close and settings controls are not.
- [ ] M4 Rewind/fast-forward broken on touch: double-fires (touchstart plus mousedown), hold does not scan (stale closure), and it is dead in direct-audio mode (goes through the iframe-only seek). `MobileTransportControls.tsx`, `MobilePlayer.tsx`
- [ ] M5 Timeline touch seeking lacks `touch-action: none` and a `touchcancel` handler (listener can stick). `src/components/MobileTimeline.tsx`
- [ ] M6 "Start Listening" unmounts and rebuilds the preloaded YouTube player (different root element types in the two branches). `src/components/MobilePlayer.tsx`
- [ ] M7 `/manifest.json` is the Chrome-extension manifest, not a web app manifest, so Android cannot install the PWA standalone. Needs a separate `site.webmanifest` plus 192 and 512 icons. `public/manifest.json`, `index.html`
- [ ] M8 The saved theme is only applied once the Settings dialog mounts, so the title screen always shows the default theme. `src/hooks/useTheme.ts`, `SettingsDialog.tsx`

### LOW
- [ ] Pitch row mount/unmount shifts the transport by about 20px. `MobilePlayer.tsx`
- [ ] Sticky hover states on touch (`hoverOnlyWhenSupported`). `tailwind.config.ts`, `src/index.css`
- [ ] `/library` page has no safe-area padding and is linked from nowhere. `src/pages/Library.tsx`
- [ ] Remaining `100vh` uses in Auth, NotFound, ErrorBoundary and Library. `src/pages/`, `src/components/ErrorBoundary.tsx`
- [ ] Three product names: "Discogs Radio" (title and apple meta), "Discogs Stream" (UI), "Discogs Vinyl Stream" (manifest). `index.html`, `public/manifest.json`
- [ ] apple-touch-icon is a 96px favicon. `index.html`, `public/icons/`
- [ ] theme-color `#000` versus background `#111318`. `index.html`
- [ ] Toasts have no safe-area offset. `src/components/ui/sonner.tsx`, `src/components/ui/toaster.tsx`

## Next — decisions made, work remaining

Title screen: done 2026-11-21 — the main block Carlos approved (connect card, Start Listening, demo crate) is unchanged; sign-in and the install hint moved to a quiet footer, and the screen now scrolls on short phones (audit item M1).

**Order of work**: see "Release order" at the top of the Roadmap.

Done 2026-11-21 (playlist-panel second pass, not yet merged): the filter redesign and the playlist editor redesign below. Step 1 of the old order, "playlist panel second pass", is finished; what remains before Decks is merge, verify direct audio, and the mobile audit backlog.

### Playlist filter redesign — decided and built (2026-11-21)
Carlos chose option A, "one rail, one picker". Built in the playlist-panel second pass; full research in [docs/research/filters.md](docs/research/filters.md).

- One horizontally scrolling, never-wrapping row of chips: Sort, each facet with two or more values in the queue, then the Collection / Wantlist source toggles. Applied filters sit in a second single row as removable chips, with "Clear all" and a "Save N as playlist" chip.
- Tapping a facet replaces the panel body with a picker (no second sheet): draft selection, a search field for facets with more than 8 values, counts that ignore values returning nothing, and an apply button that states the result count. No cap on values; the picker scrolls and searches.
- Logic lives in `src/lib/facets.ts`; UI in `src/components/playlist/FacetRail.tsx` and `FacetPicker.tsx`.
- Not yet tried on a real iPhone (see `memorystate.md`).

### Playlist editor redesign — decided and built (2026-11-21)
Carlos chose option A, "explicit Edit mode", plus two things from option C: the running set length and "Move to position…". Built in the playlist-panel second pass; full research in [docs/research/playlist-editors.md](docs/research/playlist-editors.md).

- Tapping a playlist opens `src/components/playlist/PlaylistEditor.tsx`. Listen mode by default, with the running set length per row, "Play in order" and "Shuffle". `Edit` adds rename, a red remove control, a row-number chip for "Move to position…", a drag handle (handle-only drag, arrow keys as the non-drag alternative), "Add tracks from library" and delete. Removing, moving and deleting show an in-panel Undo notice for 6 seconds.
- Play in the playlist's own order: `usePlayer` takes an `orderedContextKey` option, so a hand-ordered playlist is not re-sorted by `sortSequential`.
- BPM and key columns (option C) were not built; see the ideas list.

### Verify direct audio in production
The reworked `invidious-audio` (races the vetted Invidious list then Piped within about 8s, prefers m4a) and `yt-dlp-audio` (501 `yt_dlp_unavailable` on Supabase) are in `c980540`; the client probe timeout is 9s. Not verified in production because the dev sandbox has no egress. After merge and the CI deploy: play a few tracks, confirm the `<audio>` engine takes over from the iframe, and confirm the pitch fader becomes active. If it never engages, the instance lists are the first suspect (they have rotted twice, see HISTORY 2026-07-18 and 2026-07-20).

## Decks mode (desktop)

Spec stub. Requested by Carlos on 2026-11-21; planned, not built.

- Desktop-only mode with two turntables and a mixer.
- Per-deck pitch.
- Touch, nudge and scratch on the platter.
- A vinyl-mode interface, driven by the trackpad.

Constraint: the YouTube IFrame API's `setPlaybackRate` rounds an unsupported rate "to the nearest supported value in the direction of 1", so a +/-8% vinyl pitch is impossible on the iframe engine. Consequence: real pitch, nudge and scratch need the direct `<audio>` engine (`playbackRate` with `preservesPitch=false`), which today depends on `invidious-audio` resolving a stream (see "Verify direct audio in production"). A track with no direct stream cannot be pitched on a deck. Whether two simultaneous `<audio>` elements work on the target browsers is unverified.

Architecture, from [docs/research/decks.md](docs/research/decks.md):

**What each engine can do**

| Control | YouTube iframe | Direct `<audio>` |
|---|---|---|
| Play, cue point, seek | yes | yes |
| Channel faders, crossfader | yes — `setVolume` 0–100 only | yes — `volume` with proper curves |
| Pitch fader ±8% / ±16% | no — rate rounds toward 1 | yes — `playbackRate`, `preservesPitch=false` |
| Nudge (platter edge) | rough, by small seeks | yes — brief rate bend, then back to the fader value |
| Spinning platter + position marker | yes | yes |
| Scratch (platter top) | no | only with decoded audio |
| 3-band EQ / filter | no — iframe audio cannot enter Web Audio | only if the stream sends CORS headers (otherwise `createMediaElementSource` outputs silence) — untested |
| Headphone pre-listen | no | no (a browser has one output) |

**Decisions**
- Route `/decks`, desktop only (offered at ≥1024px with a fine pointer); it reads the library from the cloud cache and falls back to the demo crate.
- One `Deck` abstraction over both engines (`play / pause / seek / getTime / getDuration / setRate / getRate / setVolume`). Loading a track cues the iframe at once and probes for a direct stream in parallel; if the stream arrives before the deck is started, the deck uses `<audio>`. No mid-track engine swap on a deck.
- The pitch readout shows the rate the engine reports, not the fader position, and a deck on the iframe engine shows its pitch fader as locked with the reason.
- Crossfader: constant-power by default (`gainA = cos(π/2·x)`, `gainB = cos(π/2·(1−x))`), with a sharp-cut option.
- Platter: 33⅓ rpm, so one revolution is 1.8 s of audio and the marker angle is `time × 200°/s × rate`.
- Trackpad: two-finger scroll over the platter **rim** (outer ~20% of the radius) = nudge; click-drag on the platter **top** = hold and scrub, mapping rotation to time (v1 seeks on release; true scratch is v2). Pinch arrives as `wheel` with `ctrlKey` and is ignored. Pitch fader: drag, double-click to reset.
- **v1 (both engines where possible):** two decks, mixer, platters, cue, load-from-library, pitch + nudge on `<audio>` decks.
- **v2 (only if streams can be fetched with CORS):** decode to an `AudioBuffer` (about 85 MB per four-minute stereo deck) for real scratch, EQ, and BPM detection for beat-matching.
- **Blocked on:** proving direct audio in production (see above). If it does not engage, Decks ships as a volume-only mixer and the pitch work waits.

Unverified: YouTube's terms on two overlapping embedded players; reverse playback (`playbackRate < 0`) outside Safari; how other browser DJ tools handle pitch on YouTube sources.

## Roadmap

Status as of 2026-11-29. This is the single list of everything planned, in progress or done; the sections above hold the detail for the items they are linked from. "Done" items cite the commit or date; details are in `docs/HISTORY.md`.

**Release order** (what happens next, in order)
1. R1 Merge `claude/check-out-jkrunj` to master. Ships to production: the virtualized playlist and search (`0e24a87`), demo crate, `/links` page and direct-audio rework (`c980540`), title-screen tidy (`796d4cf`), and the filter rail, playlist editor and play-in-order (`763e32a`, `815caef`). CI deploys `invidious-audio` and `yt-dlp-audio`. Waiting on Carlos's go-ahead.
2. R2 On a real iPhone, after the merge: drag reorder in the editor, the facet picker with the keyboard open, a playlist played in order from start to end.
3. R3 Verify direct audio in production (gate for G2 onward; see "Verify direct audio in production").
4. Phase F, HIGH items first.
5. Phase G v1, then v2 if R3 allows it.
6. Sync and install: B9, M7 / D3, then B5.

**Phase A — Audio engine: done (`4eed9e2`, 2026-07-17)**
- [x] A1 Direct audio (yt-dlp/Invidious to HTML5 `<audio>`) in MobilePlayer, iframe kept as the engine that plays first. Reworked in `c980540`, production behaviour unverified.
- [x] A2 Media Session API (lock-screen artwork and transport), `useMediaSession`
- [x] A3 Candidate failover (cached `youtube2` tried before re-searching on error 150/101)
- [x] A4 Set-length totals in the playlist sheet header
- [x] A5 +/-8% pitch fader (`usePitch`, `preservesPitch=false`); active only on the direct engine

**Phase B — Collector surfaces**
- [x] B1 Wantlist price badges (`useWantlistPrices`, `4eed9e2`)
- [x] B2 Crate-digging filters (genre / label / decade / country; no style facet because styles fold into `genre` at ingest). Done 2026-07-17, merged in PR #20 (`71463b9`). Redesign done 2026-11-21 (the rail and picker, `src/lib/facets.ts`), not yet merged; see "Next".
- [ ] B3 Cue preview mode (long-press a row for a low-volume preview stream; needs the direct engine)
- [ ] B4 Wire the `'similar'` source end to end (extension similar-releases to playable tracks)
- [ ] B5 Wantlist thumbs-down release-check flow. Specified 2026-07-20, deliberately not built (per Carlos). Thumbs-down on a wantlist track prompts "This will remove this track — check all tracks from this release?". On yes, queue that release's remaining tracks sequentially; if every track of the release ends up thumbs-down, remove the release from the wantlist (Discogs API delete for OAuth users, local removal for CSV). Needs release-level grouping of preferences, a confirm dialog, a sequential release playback mode, and a wantlist-remove call in `discogs-api`.
- [x] B6 (new) User playlists: `useUserPlaylists`, localStorage, ids not copies, Queue / Playlists tabs (`0e24a87`). Editor done 2026-11-21 (rename, reorder, move to position, undo, play in order), not yet merged; see "Next".
- [x] B7 (new) Demo crate: 25 electro and techno records, `?demo` deep link, session-only (`c980540`)
- [x] B8 (new) Playlist panel second pass (`763e32a`, `815caef`, not yet merged): filter rail and picker, Sort with Year and Label, save a filtered view as a playlist, playlist editor (rename, drag reorder, Move to position, add from library, delete), Undo for remove / move / delete, running set length, play in the playlist's own order, sans panel title.
- [ ] B9 Playlists in Supabase (`user_playlists` table) so they follow the listener across devices. The localStorage shape already matches. Part of C1.
- [ ] B10 Bulk select in the playlist editor (remove or move several rows at once).
- [ ] B11 Playlist export and share: copy a playlist as text or CSV, and a shareable link. Not designed.
- [ ] B12 BPM and key columns for the DJ-crate view. Needs data the Track model does not have; source undecided.
- [ ] B13 Marketplace data in Now Playing (lowest / median / highest price) and actions (add to wantlist or collection, open on Discogs).

**Phase C — Unification and structure**
- [ ] C1 Extension and PWA state bridge (crates, playlists, carts). Partly addressed: PWA user playlists exist, are localStorage-only, and use a model shaped like a future `user_playlists` table (id / name / track_ids / timestamps), so the Supabase move is a transport change. Extension crates, playlists and carts still live in a private IndexedDB (`src/lib/db.ts`); a JSON export/import is the first step.
- [ ] C2 One shared virtualized playlist component. The PWA sheet is virtualized (D2); the extension `src/components/panel/NowPlayingView.tsx` does not use `@tanstack/react-virtual`.
- [ ] C3 Shared THEMES and SourceType constants. The SourceType half is partly done (MobilePlaylistSheet imports from SourceFilters); consolidation into `types/track.ts` is open.
- [ ] C4 Bandcamp: restore behind a Settings flag or strip the plumbing (`bandcampEmbedSrc`, provider fields). `vercel.json` still mentions Bandcamp in its CSP.

**Phase D — Performance and delivery**
- [x] D1 Code-splitting: lazy `/auth` and `/library`, manualChunks. Done 2026-07-17 (`279af58`); main chunk 712 kB to 312 kB.
- [x] D2 Virtualization for large collections: `@tanstack/react-virtual`, 1800 tracks mount 22 rows. Done 2026-11-11 (`0e24a87`).
- [ ] D3 PWA offline shell (service worker and cover cache). No service worker found in `src/`, `public/` or `index.html`. Related: M7 above.
- [x] D4 CI gate (npm ci, test, lint, typecheck, build): `.github/workflows/ci.yml` (`4eed9e2`)
- [ ] D5 Offline cache in IndexedDB instead of localStorage (about 5 MB ceiling; unverified at 10k tracks). Detail in the ideas list.
- [ ] D6 Progressive hydration: render after the first 1000 cached tracks, load the rest in the background.
- [ ] D7 Server-side pre-resolution for huge collections (raise the weekly rescan budget or add an on-demand pass).
- [ ] D8 Dirty-row upserts (upsert only changed rows instead of every row per burst).

**Phase E — Hardening and quality**
- [ ] E1 Scheduler tests (fake-timer specs for `useBackgroundVerifier`, `usePlayer` invariants). `usePlayer.test.ts` was added 2026-11-21 (the render-time anchoring and ordered-context behaviour); `useBackgroundVerifier` still has no test.
- [ ] E2 Cover-art write path through an edge function, then lock `release_cover_art` RLS (it is still world-writable by anon)
- [ ] E3 Dedicated `SESSION_SECRET` env (remove the service-role fallback)
- [ ] E4 Tighten the CSP once C4 is decided
- [ ] E5 Rotate the Discogs consumer secret (brief exposure 2026-07-17; the leak is fixed). Needs Carlos.
- [ ] E6 Code review of `0e24a87` and of the playlist-panel second pass. The review agent for `0e24a87` hit a usage limit and never finished; neither has had an independent review.
- [ ] E7 Bring `docs/CODEBASE-FUNCTIONS.md` up to date (stale since July) or delete it.
- [ ] E8 Component tests for the playlist panel (rail, picker, editor). Today only the pure logic and the hooks are tested; the panel was checked by driving a headless browser.

**Phase F — Mobile polish (the audit backlog under "Now")**
- [x] F1 Title screen scrolls on short phones, footer for sign-in and install hint (M1, `796d4cf`)
- [ ] F2 Settings dialog scrolls and can always be closed (H1)
- [ ] F3 Player fits small phones and landscape: `h-dvh`, scrolling `main` (H2)
- [ ] F4 No page bounce or pull-to-refresh during playback (M2)
- [ ] F5 Tap targets of 40px or more outside the playlist panel: transport row, header menu button (also needs an aria-label), dialog close, settings controls, clear-CSV X (M3). The playlist panel part is done (B8).
- [ ] F6 Rewind / fast-forward on touch, including direct-audio mode (M4)
- [ ] F7 Timeline touch seeking: `touch-action: none`, `touchcancel` (M5)
- [ ] F8 Keep the preloaded YouTube player across "Start Listening" (M6)
- [ ] F9 Real web app manifest and 192 / 512 icons so Android can install the PWA (M7); pairs with D3
- [ ] F10 Apply the saved theme on the title screen (M8)
- [ ] F11 The LOW items: pitch-row layout shift, sticky hover on touch, `/library` safe area, remaining `100vh`, one product name instead of three, apple-touch-icon, theme-color, toast safe area
- [ ] F12 Typography pass: the panel title moved from the serif display face to bold sans on 2026-11-21 at Carlos's request. Decide whether the remaining serif headings (the player's track title, the global `h1, h2, h3` rule in `src/index.css`) follow.
- [ ] F13 Playlist panel details noticed while testing: reopening the panel after "Play in order" lands on the editor rather than the queue; row numbers do not renumber while a drag is in flight.

**Phase G — Decks mode, desktop (see "Decks mode (desktop)")**
- [ ] G1 Gate: direct audio proven in production (R3). If it never engages, G4 and G5's nudge wait and Decks ships as a volume-only mixer.
- [ ] G2 `Deck` abstraction over both engines (`play / pause / seek / getTime / getDuration / setRate / getRate / setVolume`); check that two `<audio>` elements and two iframes can play at once.
- [ ] G3 `/decks` route, desktop only: two decks, load from library, cue, channel faders, constant-power crossfader with a sharp-cut option.
- [ ] G4 Per-deck pitch fader (±8% / ±16%) on `<audio>` decks, with the fader shown locked and the reason given on iframe decks.
- [ ] G5 Vinyl interface: spinning platters at 33⅓ rpm with a position marker; trackpad two-finger scroll on the rim = nudge, click-drag on the top = hold and scrub.
- [ ] G6 v2, only if streams can be fetched with CORS: decoded audio for real scratch, 3-band EQ / filter, BPM detection for beat-matching.
- [ ] G7 Open questions to settle before G3: YouTube's terms on two overlapping embedded players; reverse playback outside Safari.

**Phase H — Launch and sharing**
- [x] H1 Link-in-bio page at `/links` (`c980540`; live after R1)
- [x] H2 Instagram story kit: three 1080×1920 frames, caption and bio line (2026-11-21; produced outside the repo, not stored in it)
- [ ] H3 Post it: the link sticker points at `/links`, so this waits for R1.
- [ ] H4 Decide whether the story frames and their source belong in the repo (for example `docs/press/`).

## Ideas parking lot

Not committed to a phase. Items already in the roadmap are not repeated.

Enormous collections (look-in of 2026-07-18; the caps were removed, these are the next bottlenecks; tracked as D5 to D8):
- **localStorage ceiling** (about 5 MB): a 10k-track collection's JSON may exceed it and writes would throw silently. Move the offline cache to IndexedDB (the extension's `src/lib/db.ts` is a ready pattern) with a localStorage fallback for small sets. Unverified at 10k tracks.
- **Progressive hydration**: `track-cache` `get` returns everything, but the client waits for the full payload before first render. Stream page by page (first 1000 gives an instant player, the rest in the background).
- **Server-side pre-resolution**: for huge sets the client verifier (about 1 track per second) takes hours. Raise the weekly rescan's per-pass row budget or add an on-demand "resolve my pending tracks" server pass.
- **Dirty-row upserts**: the 500ms-debounced upsert rewrites all rows each burst (20 chunked requests per save at 10k tracks). Track dirty ids and upsert only changed rows.

Playlist follow-ups (2026-11-21) are now roadmap items B9 to B12.

Other:
- Cue preview via a second concurrent stream (see B3), the record-store listening booth behaviour.
- Marketplace data in the Now Playing panel (now B13): listed in the old PRD as P1, only the wantlist price badge is built. Unverified how much of this exists in the extension panel.
- Open questions carried from the old PRD: whether wantlist items auto-import to the collection after a purchase action, how long marketplace prices should be cached (the `discogs-public` path proxy caches 24h), and whether BPM/key detection is in scope for DJs.
