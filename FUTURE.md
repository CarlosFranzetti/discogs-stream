# FUTURE — Discogs Stream

Everything forward-looking. Current state is in `memorystate.md`; finished work is in `docs/HISTORY.md`. Move an item to HISTORY (as part of a dated entry) when it ships.

## Now

Mobile UX audit backlog (tracked in the roadmap as Phase F). A read-only audit found these; only M1 is fixed (M3 partly).

### HIGH
- [ ] H1 Settings dialog cannot scroll and can become unclosable on small phones: needs a max-height and inner scroll. `src/components/SettingsDialog.tsx`, `src/components/ui/dialog.tsx`
- [ ] H2 Player uses `h-screen` (100vh) and `main` is `overflow-hidden`, so on iPhone SE and in landscape the bottom controls are clipped. Use `h-dvh` with a vh fallback and let `main` scroll. `src/components/MobilePlayer.tsx`

### MEDIUM
- [x] M1 (fixed 2026-11-21) Title screen is `h-screen overflow-hidden` with no scroll child; rows fall below the fold on small phones. `src/components/MobileTitleScreen.tsx`
- [ ] M2 No `overscroll-behavior` on html/body: page bounce and pull-to-refresh can reload the page and kill playback. `src/index.css`
- [ ] M3 Tap targets well under 40px: transport row (20-28px), header menu button (28px, no aria-label), dialog close (16px), settings pills and buttons, title-screen clear-CSV X (12px). `MobileTransportControls.tsx`, `MobilePlayer.tsx`, `ui/dialog.tsx`, `SettingsDialog.tsx`, `MobileTitleScreen.tsx`
  - Note 2026-11-21: the playlist panel's own tap targets were enlarged (36-44px) in the second pass, so that part is addressed. The transport row, dialog close and settings controls are not.
  - Note 2026-11-30: the header menu button now has an aria-label and a 40px target (on branch `9719e15`, not merged).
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

Done 2026-11-21 (playlist-panel second pass, merged 2026-11-30 as `71a555a`): the filter redesign and the playlist editor redesign below. Direct audio was answered 2026-11-30 (it does not work); what remains is the new branch work (merge and verify), real-device checks, and the mobile audit backlog.

### Playlist filter redesign — decided and built (2026-11-21)
Carlos chose option A, "one rail, one picker". Built in the playlist-panel second pass; full research in [docs/research/filters.md](docs/research/filters.md).

- One horizontally scrolling, never-wrapping row of chips: Sort, each facet with two or more values in the queue, then the Collection / Wantlist source toggles. Applied filters sit in a second single row as removable chips, with "Clear all" and a "Save N as playlist" chip.
- Tapping a facet replaces the panel body with a picker (no second sheet): draft selection, a search field for facets with more than 8 values, counts that ignore values returning nothing, and an apply button that states the result count. No cap on values; the picker scrolls and searches.
- Logic lives in `src/lib/facets.ts`; UI in `src/components/playlist/FacetRail.tsx` and `FacetPicker.tsx`.
- Live since 2026-11-30. Not yet tried on a real iPhone (see `memorystate.md`).

### Playlist editor redesign — decided and built (2026-11-21)
Carlos chose option A, "explicit Edit mode", plus two things from option C: the running set length and "Move to position…". Built in the playlist-panel second pass; full research in [docs/research/playlist-editors.md](docs/research/playlist-editors.md).

- Tapping a playlist opens `src/components/playlist/PlaylistEditor.tsx`. Listen mode by default, with the running set length per row, "Play in order" and "Shuffle". `Edit` adds rename, a red remove control, a row-number chip for "Move to position…", a drag handle (handle-only drag, arrow keys as the non-drag alternative), "Add tracks from library" and delete. Removing, moving and deleting show an in-panel Undo notice for 6 seconds.
- Play in the playlist's own order: `usePlayer` takes an `orderedContextKey` option, so a hand-ordered playlist is not re-sorted by `sortSequential`.
- BPM and key columns (option C) were not built; see the ideas list.

### Direct audio in production — answered 2026-11-30: it does not work
The reworked `invidious-audio` (races the vetted Invidious list then Piped within about 8s, prefers m4a) and `yt-dlp-audio` (501 `yt_dlp_unavailable` on Supabase) were deployed by CI on the merge (both v9). Production logs of 2026-11-30 00:03 UTC: every `invidious-audio` call returned 502. Instance failures: yewtu.be 403, inv.nadeko.net 403, invidious.nerdvpn.de 403, invidious.f5.si 530, iv.melmac.space TLS certificate mismatch, pipedapi.adminforge.de 403, api.piped.private.coffee 500, pipedapi.reallyaweso.me 502. `yt-dlp-audio` returns 501 as designed.

Consequence: the `<audio>` engine never engages, the pitch fader stays inactive, and the client disables the probe after three failures per session. Public instances have rotted before (HISTORY 2026-07-18, 2026-07-20) and all of them fail now. The only route identified so far is a self-hosted yt-dlp or Invidious; see roadmap item A6.

## Decks mode (desktop)

Requested by Carlos on 2026-11-21. v1 built 2026-11-30 on the YouTube iframe engine (commit `9719e15`, not merged); see Phase G for what exists and what is missing.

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
- **Blocked on:** a working direct-stream source. Direct audio does not work in production (see above), so Decks v1 is a volume mixer on two hidden YouTube players with the pitch fader drawn but locked. Real pitch, nudge-by-rate and scratch wait until a direct-stream source exists (roadmap A6).

Unverified: YouTube's terms on two overlapping embedded players; reverse playback (`playbackRate < 0`) outside Safari; how other browser DJ tools handle pitch on YouTube sources.

## Roadmap

Status as of 2026-12-04. This is the single list of everything planned, in progress or done; the sections above hold the detail for the items they are linked from. "Done" items cite the commit or date; details are in `docs/HISTORY.md`.

**Release order** (what happens next, in order)
1. R0 Merge `claude/check-out-jkrunj` (`bd55352`, `9719e15`, the Claude Code setup, and the 2026-12-04 review-round fixes `1624f7d`, `40e5a3a`, `9ce7751`, `96b0e31`, `206e222`, `3dbb75c`, `3bf50cc`) to master. CI then deploys `discogs-api`, `discogs-auth`, `discogs-public`, `invidious-audio`, `track-cache`, `youtube-rescan-weekly`, `youtube-search` and `yt-dlp-audio`. Before or with the merge: apply `supabase/migrations/20261204000000_rescan_log_service_role_only.sql` (not applied) and set the `DISCOGS_CALLBACK_ORIGINS` function secret with the exact origin of any preview or other local port that must sign in (there is no pattern match). After: check the function logs (`discogs-public` should log 429 / 502 instead of 500; any `track-cache ... db_error:` line names the real cause) and that Discogs sign-in still completes. None of the function changes has been deployed or run. Waiting on Carlos.
2. R2 Real-device checks: the playlist panel on a real iPhone (drag reorder in the editor, the facet picker with the keyboard open, a playlist played in order), then the desktop workspace and Decks on a real Mac with a trackpad and in Safari. No audible playback has been tested for Decks.
3. Phase F, HIGH items first.
4. Phase G: v1 exists on the iframe engine; the gaps are listed there. Pitch, nudge-by-rate and scratch wait on A6.
5. Sync and install: B9, M7 / D3, then B5.

Done: R1 (merge of `claude/check-out-jkrunj` as PR #23, `71a555a`, 2026-11-30; CI deployed `invidious-audio` and `yt-dlp-audio` v9). R3 answered 2026-11-30: direct audio does not work in production (see "Direct audio in production"); the gate for G4 failed.

**Phase A — Audio engine: done (`4eed9e2`, 2026-07-17)**
- [x] A1 Direct audio (yt-dlp/Invidious to HTML5 `<audio>`) in MobilePlayer, iframe kept as the engine that plays first. Reworked in `c980540`; verified 2026-11-30 not to engage in production (see A6).
- [x] A2 Media Session API (lock-screen artwork and transport), `useMediaSession`
- [x] A3 Candidate failover (cached `youtube2` tried before re-searching on error 150/101)
- [x] A4 Set-length totals in the playlist sheet header
- [x] A5 +/-8% pitch fader (`usePitch`, `preservesPitch=false`); active only on the direct engine, so inactive in production today
- [ ] A6 Find a working direct-audio source. Every public Invidious and Piped instance fails (403, 530, 500, 502, TLS mismatch; see "Direct audio in production"). The only route identified so far is a self-hosted yt-dlp or Invidious that the `invidious-audio` / `yt-dlp-audio` functions can reach. Unblocks the pitch fader, B3 and Decks pitch / nudge / scratch. Researched 2026-11-30 (`docs/research/2026-11-30/direct-audio-sources.md`): no public route exists; the only technical route is a private yt-dlp resolver plus byte proxy on a home connection, which breaches YouTube's terms. The file has a one-hour experiment with pass and kill criteria. Carlos's decision.

**Phase B — Collector surfaces**
- [x] B1 Wantlist price badges (`useWantlistPrices`, `4eed9e2`)
- [x] B2 Crate-digging filters (genre / label / decade / country; no separate style facet: `genre` is the release's first genre, else its first style; splitting styles out is open, see I9). Done 2026-07-17, merged in PR #20 (`71463b9`). Redesign done 2026-11-21 (the rail and picker, `src/lib/facets.ts`), live since 2026-11-30; see "Next".
- [ ] B3 Cue preview mode (long-press a row for a low-volume preview stream; needs the direct engine, so blocked on A6)
- [ ] B4 Wire the `'similar'` source end to end (extension similar-releases to playable tracks)
- [ ] B5 Wantlist thumbs-down release-check flow. Specified 2026-07-20, deliberately not built (per Carlos). Thumbs-down on a wantlist track prompts "This will remove this track — check all tracks from this release?". On yes, queue that release's remaining tracks sequentially; if every track of the release ends up thumbs-down, remove the release from the wantlist (Discogs API delete for OAuth users, local removal for CSV). Needs release-level grouping of preferences, a confirm dialog, a sequential release playback mode, and a wantlist-remove call in `discogs-api`.
- [x] B6 (new) User playlists: `useUserPlaylists`, localStorage, ids not copies, Queue / Playlists tabs (`0e24a87`). Editor done 2026-11-21 (rename, reorder, move to position, undo, play in order), live since 2026-11-30; see "Next".
- [x] B7 (new) Demo crate: 25 electro and techno records, `?demo` deep link, session-only (`c980540`)
- [x] B8 (new) Playlist panel second pass (`763e32a`, `815caef`, merged 2026-11-30): filter rail and picker, Sort with Year and Label, save a filtered view as a playlist, playlist editor (rename, drag reorder, Move to position, add from library, delete), Undo for remove / move / delete, running set length, play in the playlist's own order, sans panel title.
- [ ] B9 Playlists in Supabase (`user_playlists` table) so they follow the listener across devices. The localStorage shape already matches. Part of C1.
- [ ] B10 Bulk select in the playlist editor (remove or move several rows at once).
- [ ] B11 Playlist export and share: copy a playlist as text or CSV, and a shareable link. Not designed.
- [ ] B12 BPM and key columns for the DJ-crate view. Needs data the Track model does not have; source undecided. Sources researched 2026-12-04 (`docs/research/2026-12-04/bpm-key-sources.md`); see candidate J5.
- [ ] B13 Marketplace data in Now Playing (lowest / median / highest price) and actions (add to wantlist or collection, open on Discogs). Median price is candidate J9.
- [x] B14 (new) Collection / Wantlist source switch (`9719e15`, not merged): the two chips at the end of the filter rail are replaced by a full-width three-way switch at the top of the queue (All / Collection / Wantlist, each with its track count; counts come from the library, so a switched-off source still shows its size). Shown only when the library has both sources and no playlist is playing. Panel prop `onSetSources`, falling back to `onToggleSource`. Driven in headless Chromium at 390×844 and on desktop with a seeded collection and wantlist; not tried on a real iPhone.
- [x] B15 (new) Desktop workspace (`9719e15`, not merged). At 1024px and wider the player sits in a 420px left column and `DesktopWorkspace` fills the rest; the header menu button and the `P` key hide / show it. Playlist panel extracted to `src/components/playlist/PlaylistPanel.tsx`. Crate mode: one to three views side by side; build playlists by dragging a row onto a playlist row or an open editor, or with the + in another view ("+ adds to <name>"). Driven in headless Chromium (two views, quick add, drag onto an editor); not tried on a real Mac. See HISTORY 2026-11-30 and `CLAUDE.md`.
- [x] B16 (new) Discogs load hardening (`bd55352`, not merged). Header auth and one prioritised request queue for `discogs-public` (`src/lib/discogsPublic.ts`), 429 passed through with `Retry-After`, retries of failed release expansions, `track-cache` de-duplication and error logging, `upsertTracks` that throws on lost rows. Not deployed, so unverified live: after the merge, check the function logs for 429 / 502 instead of 500 and for `track-cache ... db_error:` lines. The duplicate-`track_id` cause of the two `db_error` 500s is the likeliest, not proven.
- [ ] B17 Desktop gaps: the title screen and Settings are still phone-width; keyboard focus order across the docked views is not reviewed; playlist-editor rows cannot be dragged to a deck or to another playlist (only queue rows are draggable).
- [ ] B18 (new, research 2026-11-30) SoundCloud mixes: a "Mixes" area where a pasted SoundCloud URL plays through SoundCloud's official widget, title and artwork from the key-less oEmbed endpoint. No pitch (the widget has no playback rate). Store only the URL and a label: SoundCloud's API terms forbid persistently storing titles and images, and name a combined SoundCloud-with-YouTube experience as forbidden; whether that reaches widget and oEmbed use is unstated. Waiting on Carlos's answers to the questions in `docs/research/2026-11-30/soundcloud-mixes.md`.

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
- [x] D8 Dirty-row upserts. Done on the branch 2026-12-04 (`96b0e31`, not merged): the whole-library write-back is gone; only rows whose saved fields differ from what the cloud is known to hold are sent (`trackCacheSignature` / `rowCacheSignature`, one shared `trackToCacheFields` mapping), saving waits for the initial cloud load, and failures are shown once and retried with backoff (30 s doubling to 5 min). Verified by tests and a browser run with the backend blocked; not against a real account.
- [ ] D9 (new, research 2026-11-30) Cover images: use Discogs' 150px variant in list rows (about 3 KB against about 69 KB for the 600px one now used everywhere), set `width` / `height` / `decoding`, `fetchpriority="high"` on the playing cover, preconnect to the image host and Supabase, preload the next track's cover, and fix the error fallback that can blank later covers. Client only; no proxy and no service worker for Discogs images (no CORS headers; terms restrict re-hosting). `docs/research/2026-11-30/00-summary.md`
- [ ] D10 (new, research 2026-11-30) Stop repeating work on load: D8 (done on the branch; every change used to rewrite the whole library), skip re-expanding CSV releases whose per-track rows are already cached (read from code, confirm in the network panel first), and stop downloading the unused `cover2..cover4` columns. Measure a returning load before and after.

**Phase E — Hardening and quality**
- [ ] E1 Scheduler tests (fake-timer specs for `useBackgroundVerifier`, `usePlayer` invariants). `usePlayer.test.ts` was added 2026-11-21 (the render-time anchoring and ordered-context behaviour); `useBackgroundVerifier.test.ts` now exists (branch, 2026-12-04) and the branch has 251 tests in 20 files; many hooks still have no tests (tracked in E12).
- [ ] E2 Cover-art write path through an edge function, then lock `release_cover_art` RLS (it is still world-writable by anon)
- [ ] E3 Dedicated `SESSION_SECRET` env (remove the service-role fallback)
- [ ] E4 Tighten the CSP once C4 is decided
- [ ] E5 Rotate the Discogs consumer secret (brief exposure 2026-07-17; the leak is fixed). Needs Carlos.
- [ ] E6 Code review of `0e24a87` and of the playlist-panel second pass (both merged). The review agent for `0e24a87` hit a usage limit and never finished; neither has had an independent review. The branch commits (`bd55352`, `9719e15`) had no independent review until 2026-12-04, when a nine-agent review round (3 research, 6 review) covered the branch and its fixes were committed; a second pass over those fixes (three reviewers, fixes `3dbb75c`, `3bf50cc`) found no path where a playing video is replaced, stopped or skipped, and fixed the edge cases it found (see HISTORY 2026-12-04).
- [ ] E7 Bring `docs/CODEBASE-FUNCTIONS.md` up to date (stale since July) or delete it.
- [ ] E8 Component tests for the playlist panel (rail, picker, editor). `PlaylistPanel.test.tsx` (7 tests, 2026-11-30) covers the panel; the facet picker and editor have no component tests.
- [x] E9 (new) Research ledger: `docs/research/INDEX.md` lists every question already looked up, with a re-check date, and `CLAUDE.md` tells future sessions to read it first (2026-11-30).

**Phase F — Mobile polish (the audit backlog under "Now")**
- [x] F1 Title screen scrolls on short phones, footer for sign-in and install hint (M1, `796d4cf`)
- [ ] F2 Settings dialog scrolls and can always be closed (H1)
- [ ] F3 Player fits small phones and landscape: `h-dvh`, scrolling `main` (H2)
- [ ] F4 No page bounce or pull-to-refresh during playback (M2)
- [ ] F5 Tap targets of 40px or more outside the playlist panel: transport row, dialog close, settings controls, clear-CSV X (M3). The playlist panel part is done (B8); the header menu button now has an aria-label and a 40px target (`9719e15`, not merged).
- [ ] F6 Rewind / fast-forward on touch, including direct-audio mode (M4)
- [ ] F7 Timeline touch seeking: `touch-action: none`, `touchcancel` (M5)
- [ ] F8 Keep the preloaded YouTube player across "Start Listening" (M6)
- [ ] F9 Real web app manifest and 192 / 512 icons so Android can install the PWA (M7); pairs with D3
- [ ] F10 Apply the saved theme on the title screen (M8)
- [ ] F11 The LOW items: pitch-row layout shift, sticky hover on touch, `/library` safe area, remaining `100vh`, one product name instead of three, apple-touch-icon, theme-color, toast safe area
- [ ] F12 Typography pass: the panel title moved from the serif display face to bold sans on 2026-11-21 at Carlos's request. Decide whether the remaining serif headings (the player's track title, the global `h1, h2, h3` rule in `src/index.css`) follow.
- [ ] F13 Playlist panel details noticed while testing: reopening the panel after "Play in order" lands on the editor rather than the queue; row numbers do not renumber while a drag is in flight.

**Phase G — Decks mode, desktop (see "Decks mode (desktop)")**
- [x] G1 Gate: direct audio proven in production. Answered 2026-11-30: the gate failed (see "Direct audio in production"). G4 is blocked; v1 ships on the iframe engine.
- [~] G2 Two decks, started in v1 (`9719e15`, not merged), on the iframe engine only: `src/components/decks/` (`DecksView`, `DeckPanel`, `DeckControls`, `Platter`, `Mixer`, `useDeck`), `src/lib/mixer.ts` (15 tests), `src/lib/youtubeApi.ts`. Each deck has its own hidden YouTube player; load with the A / B buttons on library rows, by clicking a row (first free deck) or by dragging a row onto a deck; cue, play / pause, nudge buttons, eject; on an unplayable video (embedding disabled, removed) a deck tries up to two other uploads before showing an error. There is no `<audio>` deck. Not verified: two streams playing at once, the fallback to another upload.
- [~] G3 Mixer and layout, started in v1: channel faders, master, crossfader with Smooth (constant power) and Cut curves; keys Q / P play, A / L cue. Entering Decks pauses the single player, hides its column and turns its transport keys off. This is a mode of the desktop workspace, not a `/decks` route. Mixer volume reached the deck's video element in headless Chromium (0.57 = master 0.8 × centre crossfade). Vertical faders in Safari are a known doubt.
- [ ] G4 Per-deck pitch fader (±8% / ±16%). Blocked on A6. The fader is drawn but locked, with the reason shown.
- [~] G5 Vinyl interface, started in v1: platter turns at 33⅓ rpm with a position marker; click-drag on the platter top scrubs (seeks on release); two-finger scroll on the rim nudges by small seeks. Not tried on a real trackpad. Missing: real scratch, nudge by rate.
- [ ] G6 v2, only if streams can be fetched with CORS (needs A6 first): decoded audio for real scratch, 3-band EQ / filter, BPM detection for beat-matching.
- [ ] G7 Open question: YouTube's terms on two overlapping embedded players; reverse playback outside Safari.
- [ ] G8 Decks gaps found in v1: no BPM; scrub seeks on release only; the library is a single view while in Decks; (decks state loss on leaving Decks is fixed on the branch 2026-12-04: decks stay mounted, see G10); small laptop heights (under about 800px) leave little room for the library under the decks. No audible playback has been tested (the sandbox's YouTube embeds all answer "Video unavailable"), so deck play, time advance, scrub and nudge seeks are unverified.
- [ ] G9 (new, research 2026-11-30) YouTube policy position. The policy text asks for a player of at least 200x200 that is not obscured and forbids separating audio from video; this has applied to the whole app's hidden player from the start, not only to Decks. The multiple-player sentence is about players that play automatically. Options: accept the risk for a personal app, or show each player visibly at 200x200 or more. Carlos's decision. `docs/research/2026-11-30/youtube-player-rules-and-decks.md`

**Phase H — Launch and sharing**
- [x] H1 Link-in-bio page at `/links` (`c980540`; live since 2026-11-30)
- [x] H2 Instagram story kit: three 1080×1920 frames, caption and bio line (2026-11-21; produced outside the repo, not stored in it)
- [ ] H3 Post it: the link sticker points at `/links`, which is live since the 2026-11-30 merge.
- [ ] H4 Decide whether the story frames and their source belong in the repo (for example `docs/press/`).

**Review round, 2026-12-04 (branch `claude/check-out-jkrunj`, not merged)**

Done on the branch:
- [x] E10 Fixes from a nine-agent review (3 research, 6 review), commits `1624f7d`, `40e5a3a`, `9ce7751`, `96b0e31`, `206e222`: player callbacks, track lookup and bounded auto-skip, changed-rows-only cloud saving, background verifier, decks and desktop, library data and storage, and edge functions / workflows (inputs validated, short stable error codes, exact-origin sign-in callback, read-only workflow permissions, CSV export escaping in `src/lib/csvExport.ts`). Small performance items: stable `useAuth` callbacks (measured 212 panel renders per 10 s of playback with two views, 12 with a stable one), one keydown listener, memoised cover / track info / transport. Details in `docs/HISTORY.md` 2026-12-04. Second pass fixes: a cloud library that cannot be read is not treated as empty (`loadTracksResult` returns `{ rows, ok }`; retries after 5 s, 15 s, 45 s, then every 2 min; after the third failure it works from the device without saving and says so, `cloudGaveUp`), cloud-loaded rows are recorded with their own signature so a return visit uploads nothing unchanged, `YouTubePlayer` stops the video on an empty id, playlist blobs that turn unreadable are copied aside, CUE latch on decks, and a CSV quote opens a quoted field only at the start of a field. Verified by 251 tests, typecheck, lint, build and headless-Chromium runs with the backend blocked; NOT verified: audible playback, real iPhone, Discogs sign-in against the changed function, sync against a real account, deployed functions.
- [x] G10 Decks stay mounted once opened: Crate to Decks, the header menu button and a window narrower than 1024px only hide them (`DesktopWorkspace` props `hidden`, `onDecksEngagedChange`; "Decks live" button). A playing deck cannot be loaded over, dropped on or ejected (message on the deck). CUE is CDJ style. Hotkeys use physical keys. Pure logic in `src/components/decks/deckLogic.ts`.

Open, found or confirmed by the review (none built):
- [ ] I1 Player: move the 100 ms time tick out of `MobilePlayer` into a small time store.
- [ ] I2 Player: batch track patches (needed before the verifier is made faster).
- [ ] I3 Player: delete the `verifiedTracks` echo state.
- [ ] I4 Player: the direct-audio hand-off should keep the iframe until the audio element is playing (dormant in production).
- [ ] I5 Player (low): a start request can be lost if another playlist change lands in the same batch.
- [ ] I6 Data: a dedicated `removed_at` (or `removed` status) for soft delete so the verifier and rescan cannot revive a removed row. Needs a schema change.
- [ ] I7 Data: store a small snapshot per playlist entry (title, artist, release, position) so entries whose id changed can be re-matched.
- [ ] I8 Data: a server-side upsert that does not put null over an existing link.
- [ ] I9 Data: split styles from genre in the Genre facet.
- [ ] I10 Data: clear the library from the screen on sign-out.
- [ ] I11 Data: decide how a CSV library and a connected account mix.
- [ ] I12 Data: show the duplicate count from `parseDiscogsCSVDetailed` on import.
- [ ] I13 Data: delete the unused `useMarketplace.callDiscogsProxy` (the function would now refuse it).
- [ ] I14 Product decision: should "Start Listening" start playback by itself? Today a video that loads after Start starts by itself on desktop, one already known is only cued, and the title screen can start audio where the browser allows it. Needs a decision and a real iPhone check before changing.
- [ ] I15 Data: a release with only SOME of its tracks saved in the cloud is restored as-is and not looked up again; the missing tracks stay missing until a re-import. Rare; needs a completeness marker per release.
- [ ] I16 Player (low): the verifier and the player both resolve the current track; the verifier's patch for the current track caused one extra save of that row in a fake-cloud check (harmless).
- [ ] G15 Decks: returning to the title screen (logo, then Reload) still unmounts the decks, and the "return to start" dialog says the decks will stop when they are loaded.
- [ ] G11 Decks: cheaper deck polling and memoisation.
- [ ] G12 Decks: design of the scrub target.
- [ ] G13 Decks: mark a track non-working from a deck.
- [ ] G14 Decks: double-click on the master fader should reset to 100%, not the initial 80%.
- [ ] D11 Performance: the animated box-shadow on the cover repaints continuously; replace it with an opacity-animated layer.
- [ ] D12 Performance: lazy-load the desktop workspace, Settings and the editors (the main chunk grew from 399 kB to 427 kB / 135 kB gzip this session).
- [ ] D13 Performance: bound memory (`releaseCache` holds full release JSON, `cachedRowsRef` holds every row).
- [ ] D14 Performance: cover scraper state re-renders the player and queries per track.
- [ ] D15 Performance: `@tanstack/react-query` is mounted with no consumers; two toast stacks ship.
- [ ] E11 Security hardening still to do (general terms; details are kept outside the repository): rate limits on the unauthenticated functions; shorter or revocable sessions and a dedicated session secret (see E3); tighten the content security policy (see E4); pin the workflow's CLI version; a scheduled purge of the search cache; remove the query-string fallback in the sign-in client once the new function is deployed; apply the `rescan_log` migration (not applied).
- [ ] E12 Housekeeping: `npm audit` reports 14 advisories (1 critical, 7 high, 6 moderate), all in build tooling. `npm audit fix` could not be run: npm stops with an internal error ("Cannot read properties of null (reading 'edgesOut')") in this checkout, with and without `--package-lock-only`; the lockfile is untouched. Retry elsewhere, then check the build and tests. Unused files and dependencies reported by knip need verifying before removal. 29 packages are a major version behind. Many hooks still have no tests.

**Phase J: Feature candidates (research 2026-12-04; candidates, not commitments)**

From `docs/research/2026-12-04/dj-feature-map.md`, `bpm-key-sources.md` and `comparable-apps.md`. Not decided, not designed.
- [ ] J1 Saved cue points and hot cues (a stored time plus a seek, so possible on the iframe engine).
- [ ] J2 Track-end warning.
- [ ] J3 Play history with timestamps and set-list export.
- [ ] J4 Automatic transitions (fader-based).
- [ ] J5 BPM and key per track. Sources researched: Deezer `bpm` by ISRC or artist and title (filled for some tracks, 0 for others), GetSongBPM (terms and caching unconfirmed); fallback is tap tempo and manual key entry stored per user. Related to B12.
- [ ] J6 Ratings, tags and colours per track.
- [ ] J7 Smart playlists (rule-based, built on `facets.ts`).
- [ ] J8 "Now for sale" and "already own" flags on wantlist rows.
- [ ] J9 Median price next to lowest and highest (related to B13).
- Not possible on YouTube iframes, so not proposed: sync, key lock, EQ, waveform, headphone cue.

## Ideas parking lot

Not committed to a phase. Items already in the roadmap are not repeated.

Enormous collections (look-in of 2026-07-18; the caps were removed, these are the next bottlenecks; tracked as D5 to D8):
- **localStorage ceiling** (about 5 MB): a 10k-track collection's JSON may exceed it and writes would throw silently. Move the offline cache to IndexedDB (the extension's `src/lib/db.ts` is a ready pattern) with a localStorage fallback for small sets. Unverified at 10k tracks.
- **Progressive hydration**: `track-cache` `get` returns everything, but the client waits for the full payload before first render. Stream page by page (first 1000 gives an instant player, the rest in the background).
- **Server-side pre-resolution**: for huge sets the client verifier (about 1 track per second) takes hours. Raise the weekly rescan's per-pass row budget or add an on-demand "resolve my pending tracks" server pass.
- **Dirty-row upserts**: done on the branch 2026-12-04 (D8): only changed rows are sent. The old behaviour was a whole-library write per burst (20 chunked requests per save at 10k tracks).

Playlist follow-ups (2026-11-21) are now roadmap items B9 to B12.

Other:
- Cue preview via a second concurrent stream (see B3), the record-store listening booth behaviour.
- Marketplace data in the Now Playing panel (now B13): listed in the old PRD as P1, only the wantlist price badge is built. Unverified how much of this exists in the extension panel.
- Open questions carried from the old PRD: whether wantlist items auto-import to the collection after a purchase action, how long marketplace prices should be cached (the `discogs-public` path proxy caches 24h), and whether BPM/key detection is in scope for DJs.
