# Which professional DJ features would make the two-deck mode and crate tools feel right, and which can be built on YouTube iframes?

- Date: 2026-12-04
- Scope: vendor manuals and feature pages for rekordbox, CDJ-3000, Serato DJ Pro, Traktor Pro, djay, Mixxx, VirtualDJ, Engine DJ. Feasibility judged against the iframe constraint in the brief (load, play, pause, seek, time and duration at about 10 Hz, volume 0-100; no samples, no fine speed, no EQ, no second output) and Discogs metadata only. Deck code read in `src/components/decks/` and `src/lib/mixer.ts`. Not done: no measurement of seek latency (nothing was run in a browser), no Serato or djay primary manual text (see log), no hardware tested.
- Check again by: 2027-06-30 (vendor feature sets and the YouTube policy text move)

## Short answer
The iframe engine supports everything that is "a stored time plus a seek" or "volume over time": hot cues, memory cues, a correct CDJ-style CUE, track-end warning, remaining time, a played history with timestamps, and fader-based auto transitions. It does not support anything that touches the signal: EQ, filters, key lock, fine pitch, sync, reverse, scratch, a headphone cue, and recording. Beat jump, beat loops and quantize need a BPM and a first-beat time, which Discogs does not give; they become possible only if the user enters or taps them. The current deck's CUE button breaks the one convention every DJ has in muscle memory: on a CDJ, CUE pressed during playback returns to the cue AND PAUSES; here it jumps and keeps playing. The crate side has the cheaper wins, because played marking, ratings, colours, tags and rule-based playlists need only local storage and the metadata already in `facets.ts`.

## Lookup log
| # | Looked up | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | `.claude/agents/researcher.md`, `docs/research/README.md`, `docs/research/INDEX.md` (file reads) | local | Brief, format, no repeats. Nothing in the index covers DJ features. | verified |
| 2 | `docs/research/2026-11-30/youtube-player-rules-and-decks.md` (file read) | local | Policy sentences used in "Policy flags" below. | verified |
| 3 | `src/components/decks/*.ts(x)`, `src/lib/mixer.ts` (file reads) | local | Code facts used in "What would feel wrong". | verified |
| 4 | WebSearch: CDJ-3000 CUE button press while paused sets cue / returns during playback | search | Found manual hosts; snippet reports Back Cue on XDJ-R1 and DDJ-ERGO. Not the CDJ-3000 text itself. | reported |
| 5 | WebFetch https://docs.pioneerdj.com/Manuals/CDJ_3000_DRI1586A_manual/?page=58 | AlphaTheta | HTTP 301 to https://downloads.support.alphatheta.com/manuals/dj-players/CDJ-3000/CDJ-3000_DRI1586A_manual (not followed). | dead end |
| 6 | WebFetch https://www.fullcompass.com/common/files/87303-CDJ3000UserManual.pdf | AlphaTheta manual, PDF mirror | Tool could not read the PDF stream; the file was saved, converted with `pdftotext`, and read directly (cue, hot cue, loop, beat jump, slip, quantize, tempo, jog, history, settings sections). | verified |
| 7 | WebSearch: rekordbox manual hot cue memory cue loop beat jump quantize slip | search | Pointed at hardware manuals and rekordbox CDN PDFs. | reported |
| 8 | WebFetch https://rekordbox.com/en/support/faq/v6/ | rekordbox | Only Traffic Light (key compatibility), 3-band waveform, cloud library. Nothing on cues/playlists. | verified (thin) |
| 9 | WebFetch https://rekordbox.com/en/features/ | rekordbox | HTTP 404. | dead end |
| 10 | WebSearch: rekordbox Instruction Manual Intelligent Playlist Related Tracks Memory Cue My Tag | search | Found https://cdn.rekordbox.com/files/20260706162433/rekordbox7.2.16_manual_EN.pdf. Snippets say Intelligent Playlist rules use < > = and not-equal. | reported |
| 11 | curl that PDF, `pdftotext` | rekordbox 7.2.16 manual | Only about 2,100 lines extracted (many pages are images), but My Tag, Related Tracks, Histories, Automix playlists, CUE Analysis, comments on cues were readable. "Intelligent Playlist" text was NOT extracted. | verified for quoted lines |
| 12 | WebFetch https://manual.mixxx.org/2.5/en/chapters/user_interface | Mixxx manual | Cue modes, hotcues, loops, quantize, keylock, rate slider direction, Auto DJ, sync, crossfader, EQ kill, PFL. Tool-summarised, not read in full. | verified (summarised) |
| 13 | WebSearch: Mixxx cue modes CDJ Pioneer | search | Confirms Pioneer cue mode exists in Mixxx; Traktor-vs-Serato loop model discussion. | reported |
| 14 | WebSearch: Serato DJ Pro manual cue points loops slip mode sync smart crates history | search | Up to 8 cues and 8 saved loops; Smart Crates; slip; Simple/Smart Sync. | reported |
| 15 | WebFetch https://support.serato.com/hc/en-us/articles/10173723082383 | Serato | HTTP 403. | dead end |
| 16 | WebSearch (serato.com only): Smart Crates, History, slip | search | Quantize snaps cues to the grid; "Sort Cues and Loops Chronologically"; slip release period; History panel lists played tracks. | reported |
| 17 | WebSearch: Traktor Pro 4 manual cue types, flux, sync, key lock, auto-mix | search | Cue types, Flux, Snap/Quantize snippets only. | reported |
| 18 | WebFetch https://www.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-usage-tutorials | NI | HTTP 301 to docs.native-instruments.com. | dead end |
| 19 | WebFetch https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/advanced-usage-tutorials | NI manual | Cue types Cue / Fade In / Fade Out / Load / Loop; Fade points also work in Cruise mode. Flux, history, preparation list, recording are headings only. | verified (thin) |
| 20 | WebSearch: VirtualDJ automix smart playlists history key lock sync pitch range | search | Automix, history, key match, pitch range snippets. | reported |
| 21 | WebFetch https://virtualdj.com/manuals/virtualdj/interface/browser/sideview/automix/ | VirtualDJ manual | Automix transition types, mix in/out points, options. | verified (summarised) |
| 22 | WebSearch: Engine DJ user guide hot cues loops library | search | 8 hot cues and 8 saved loops per track, right-click rename/recolour; Export of playlists/smartlists. PDFs not opened. | reported |
| 23 | WebSearch: algoriddim djay Pro manual Automix cue points loops | search | 16 cues per track, cue loops, Automix transitions (Fade, Filter, EQ, Echo, Neural Mix), Mix Now. Manual pages not opened. | reported |

## Findings

### A. CUE button, as the CDJ-3000 documents it (verified [6])
1. Paused: "Press the [CUE] button. A cue point is set." (CDJ-3000 manual p.51, "Setting a cue point, During pause"). Frame search with the jog while paused fine-adjusts the position first.
2. Playing: "Press the [CUE] button during playback. The track jumps to the cue point and playback is paused." (p.51, "Jumping to a cue point"). This is Back Cue.
3. Preview: "Press and hold the [CUE] button. Playback continues until you release the [CUE] button." (p.52, "Checking a cue point (Cue Point Sampler)"; step 1 is jumping to the cue point). Release returns to the cue and pauses.
4. Setting a cue while playing uses a different button: "[LOOP IN/CUE (IN ADJUST)] ... A cue point is set." And: "If you set a new cue point, the previously set cue point is cleared."
5. Saving: set a cue, press [MEMORY]. "Up to 10 cue points/loop points can be saved per track". Hot cues: A to H, "up to 8 Hot Cues per track" (p.58); with Slip on, a held hot cue "continues until you release the button. Normal playback continues in the background".
6. Auto Cue: "a cue point can be automatically set to the position immediately before the first sound in the track" (p.53). Needs the signal; not possible here.
7. Mixxx documents the same behaviour as its default and Pioneer modes [12]: "While paused at the cue point, hold Cue to preview from it; releasing returns to the cue point. While paused elsewhere, tap Cue to set a new cue point. While playing, tap Cue to jump back and pause." Its other modes (Denon, Numark, CUP) differ, so the CDJ rule is a convention, not a law; but the CDJ rule is the one for a rekordbox/CDJ audience.

### B. Other conventions the review uses
8. Jog: "Vinyl mode: Stops playback with a press on the top of the jog wheel and scratches ... CDJ mode: Does not stop playback or scratch" (p.49). Pitch bend: "Turn the outer section of the jog wheel clockwise during playback to increase the playback speed ... Stop turning it to resume the normal playback speed." So a nudge is a temporary speed change, never a position jump. Search buttons are the fast-forward/rewind.
9. Tempo slider: "To the [+] side: Increases the playback speed." Ranges "±6 (0.02%) → ±10 (0.05%) → ±16 (0.05%) → WIDE (0.5%)"; WIDE is ±100%; a TEMPO RESET button exists (p.47). Mixxx [12]: "By default, the speed increases as the slider moves down and decreases as it moves up, like turntables and CDJs." (the CDJ-3000 manual itself does not state which end is +).
10. Time: [TIME MODE] "switch[es] the time display between remaining time and elapsed time". Load protection: "When [LOAD LOCK] is set to [LOCK] ... you cannot load another track while a track is playing". Seeking by touching the overall waveform is allowed "during pause or while pressing the top of the jog wheel in Vinyl mode", not freely during playback.
11. History: "Tracks played for approximately 1 minute are recorded in the History"; played tracks show in green (p.41). rekordbox 7: "tracks which can be played for 1 minute or more in the PERFORMANCE mode ... [HISTORY yyyy-mm-dd]. Right-click a history to copy to the playlist" [11].
12. Quantize: "Cue points, loop-in points, loop-out points, and Hot Cue points are automatically set to the closest beat position"; "You cannot use the Quantize feature with tracks that have not been analyzed by rekordbox." Beat Sync likewise needs analysed tracks (p.61, 66).
13. Related Tracks (rekordbox 7): "The relation can be set with [BPM], [Key], [Matching], [Tracks in the same genre], [Ratings], My Tag, etc." Track filter adds BPM, KEY, RATING, COLOR [11]. My Tag text can be shown in the Comments column [11].
14. Automix, VirtualDJ [21]: types Smart, Fade, Fade out/Cut in, None; "Automix Length" for fades; Mix In / Mix Out points editable; options Shuffle, Remove already played, Repeat, "Mix now". Traktor: "The Fade Out and Fade In Cue Points are used for the automated Cue/Play of tracks" [19]. rekordbox: Automix playlists in PERFORMANCE mode [11]. djay: transition styles including Fade, Filter, EQ, Echo [23, reported].

### C. Feature catalogue with verdicts
Verdict key: **NOW** = needs only seek, time, volume, metadata. **DATA** = needs data we would have to get. **NO** = impossible on the iframe engine. "Vendors" lists where the feature is documented in the lookups above; absence from the list means not looked up, not absent.

**Deck transport**
| Feature | Vendors | Verdict | Why / what |
|---|---|---|---|
| CDJ CUE (set paused / back-cue-and-pause / hold-preview) | CDJ-3000, Mixxx | NOW | seek + pause + play; hold = pointer down/up. Latency of seek applies. |
| Hot cues (8 per deck, A-H, colours, names) | CDJ-3000 (8), Serato (8), Engine (8), djay (16), Mixxx (36), rekordbox (up to 16 via CUE Analysis) | NOW | Stored seconds per track id, seek then play. Latency = YouTube seek latency (not measured). |
| Memory cues / saved cue recalled on load | CDJ-3000, rekordbox (10) | NOW | Same store, recalled on load, plus "jump to next/previous memory cue". |
| Auto Cue (skip leading silence) | CDJ-3000 | NO | Needs signal level. Fallback: start at the saved cue. |
| Manual loop in/out, reloop, exit | CDJ-3000, Mixxx, Serato | NOW, with a timing limit | Timer polls time; at out-point seeks to in-point. Detection error is 0 to 100 ms from the 100 ms poll (mean about 50 ms), plus granularity of the reported time, plus seek latency (unmeasured; the IFrame reference says `allowSeekAhead` may make a new server request). Expect an audible gap or stutter. Fine for 4 s and longer, not for tight beat loops. Mitigation: extrapolate with `performance.now()` and issue the seek a fixed lead before the out-point. |
| Auto beat loops (1/2/4/8 beats), loop halve/double | CDJ-3000, Mixxx | DATA | BPM and first-beat time. User-entered or tapped. Same accuracy limit as above, worse for short loops. |
| Beat jump, loop move | CDJ-3000 (BEAT JUMP, p.62), Mixxx | DATA | Jump = seek by n x 60/BPM; needs BPM. A seek by a fixed number of seconds is NOW (not beat-accurate). |
| Quantize | CDJ-3000, Serato, Mixxx, Traktor Snap | DATA | Needs beat grid: BPM + anchor. Without it only "snap to whole second" is possible, which is not what DJs mean. |
| Slip mode (background playback continues) | CDJ-3000, Serato, Engine, Traktor Flux | NOW, same timing limit | Track the shadow position as wall-clock time while a loop or held hot cue plays; on release seek to it. Audible gap on both entry and exit. |
| Reverse, slip reverse | CDJ-3000 | NO | Needs negative rate; YouTube rates are positive and coarse. |
| Sync (tempo/phase), master tempo | CDJ-3000, all | NO | Needs fine rate; `setPlaybackRate` rounds to a short fixed list [2026-11-30 file]. |
| Key lock / key shift / key sync | CDJ-3000, rekordbox, VirtualDJ | NO | Key lock exists inside YouTube's own player but is not controllable. Key sync needs key data and shift. |
| Pitch range selector (±6/10/16/WIDE), reset | CDJ-3000 | NO for fine steps | The only legitimate control is a list from `getAvailablePlaybackRates()` (coarse). |
| Jog modes (Vinyl vs CDJ), jog weight | CDJ-3000 | PARTLY | Mode switch can change what a platter drag does (seek-on-release vs. continue). True scratch/pitch-bend NO. |
| Search (hold to fast forward/rewind) | CDJ-3000 | NOW | Repeated seeks; stutter. A hold button seeking 0.2 s per 120 ms is what exists today and it IS this. |
| Needle search / seek lock | CDJ-3000 (touch only in pause) | NOW | Disable click-to-seek while playing. |
| Load lock, load while playing guard | CDJ-3000 | NOW | Refuse or confirm a load into a playing deck. |

**Mixer**
| Feature | Vendors | Verdict | Why |
|---|---|---|---|
| Crossfader curves (smooth / sharp / cut), reverse/hamster, per-channel assign | Mixxx [12], VirtualDJ, Serato | NOW | Already done as gain math; adding curve shape, reverse and assign is pure math. |
| Channel fader curves | most mixers | NOW | Math. Note YouTube volume is probably perceptual-linear; unverified. |
| Trim/gain | all | NO for boost | `setVolume` max is 100; trim can only attenuate, so "gain" is headroom, not gain. |
| 3-band EQ, kill switches, filters | Mixxx [12], all | NO | Needs Web Audio on the signal; direct audio does not work in production [2026-11-30 direct-audio file]. |
| Cue/PFL, headphone mix, split cue | Mixxx [12] "PFL ... requires a configured headphone output" | NO | One output only. |
| Master level, meters | all | PARTLY | Only a gain readout is possible, not a signal meter. |
| Mixer effects, Neural Mix stems (djay) | djay | NO | Signal processing. |

**Track preparation and library**
| Feature | Vendors | Verdict | Why |
|---|---|---|---|
| Playlists, crates, subcrates (folders) | all | NOW | Playlists exist; folders are a UI/storage addition. |
| Smart / intelligent playlists (rule-based) | rekordbox, Serato Smart Crates, Engine smartlists | NOW (metadata fields) | Rules over genre, label, year, country, rating, colour, played; `facets.ts` already holds the matchers. BPM/key rules need DATA. |
| Ratings (stars), colours, comments, My Tag | rekordbox [11], Serato, Traktor | NOW | Local/cloud per-track fields. |
| Related tracks | rekordbox [11] (BPM, key, genre, rating, My Tag) | NOW for genre/label/year/rating/tag; DATA for BPM/key | |
| Play history with timestamps | CDJ-3000 (1 minute rule), rekordbox, Serato, VirtualDJ | NOW | Log deck, track id, start time, played seconds. |
| "Played" marking, play count, last played | CDJ-3000 green name, Mixxx | NOW | Derived from history. |
| Preparation list / next-up queue | Traktor (heading only [19]), VirtualDJ | NOW | A queue distinct from playlists. |
| BPM / key / waveform / beat grid analysis | all | NO as analysis | Needs audio. DATA only if the user types or taps BPM, or imports a rekordbox/Serato export (matching to Discogs tracks is unreliable). |
| Memory/hot cue export to hardware | rekordbox, Engine | NO | No audio file, no hardware. |

**Waveform and beat information**
| Feature | Verdict | Why |
|---|---|---|
| Waveform (overview and zoomed) | NO | Needs samples. A plain progress bar with cue and loop markers is NOW. |
| Beat grid, phase meter | DATA | Only from user tapping. |
| Key and BPM display | DATA | As above. |

**Performance aids**
| Feature | Vendors | Verdict | Why |
|---|---|---|---|
| Elapsed/remaining toggle | CDJ-3000 TIME MODE | NOW | |
| Track-end warning, countdown to end, end-of-track blink | CDJ-3000 (play mode SINGLE/CONTINUE) | NOW | `duration - time` against a threshold (say 30 s). |
| Countdown to a cue (time to next cue/loop) | rekordbox, Traktor | NOW | |
| Auto-mix / end-of-track transitions | VirtualDJ [21], Traktor Fade points [19], djay, rekordbox | NOW for fade/cut | Volume automation across two decks; Filter/EQ/Echo styles NO. Policy flag, see below. |
| On-air indicator | CDJ-3000 ON AIR DISPLAY | NOW | Show which deck is audible from fader math. |
| Auto-load next track from playlist ("CONTINUE" mode) | CDJ-3000 | NOW | |

**Recording and set export**
| Feature | Verdict | Why |
|---|---|---|
| Record the mix to audio | NO | No signal access; capturing YouTube audio would also separate it from the video (policy). |
| Set list / history export (text, CSV, copy as playlist) | NOW | Metadata and timestamps only. |
| Timestamps for a tracklist (per track start offset from set start) | NOW | |

## Ranked shortlist

### (a) Decks screen
| Rank | Feature | Smallest version worth shipping; what a DJ expects | Policy |
|---|---|---|---|
| 1 | CDJ-correct CUE | CUE while paused sets cue at the playhead; while playing it returns to cue and pauses; press-and-hold from the cue plays until release then returns. Space/keyboard hold works too. | none |
| 2 | Hot cues A-D (extend to 8) | Four pads per deck: empty pad press stores the time, filled pad press seeks and plays, a delete modifier clears; coloured; stored per track so they return on reload. | none |
| 3 | Saved cue recalled on load | Whatever cue point was last set is restored when the track loads; marker on the bar. | none |
| 4 | Track-end warning and remaining-time | Last 30 s: remaining time and bar turn amber then blink; elapsed/remaining toggle. | none |
| 5 | Load guard | Loading onto a playing deck asks first (CDJ LOAD LOCK); eject confirms while playing. | none |
| 6 | Manual loop (in, out, exit, reloop) | In/out buttons set times (while paused or playing); loop of 2 s or more only, labelled "approximate". | none; timing risk, measure first |
| 7 | Set history with timestamps | Record start, deck and played seconds; a track counts after about 1 minute (CDJ rule); "Copy tracklist" with timestamps. Also feeds the crate side. | none |
| 8 | Auto transition at track end | When deck A nears its end and B has a track: start B, fade A out over N s along the existing gain curve, stop A. Cut mode = instant. | FLAG: two players audible at once (simultaneous-play sentence) |
| 9 | Tap BPM + first beat | Tap button sets BPM and anchor per track; unlocks beat jump (n beats), beat-length loops and a BPM readout. Without sync it is only an aid. | none |
| 10 | Deck info strip from Discogs | Label, year, country, genre/style, side/position, "next on this record". A record-first context CDJs lack. | none |

### (b) Crate and playlist side
| Rank | Feature | Smallest version worth shipping; what a DJ expects | Policy |
|---|---|---|---|
| 1 | Played marking, last played, play count | Row dims or shows a tick once a track has played for a minute (the CDJ rule); filter "unplayed". | none (our own log) |
| 2 | Star rating and colour per track | Tap-to-rate, 8 colours; filters in the rail. | none |
| 3 | Rule-based smart playlist | Save the current filter set as a living playlist ("genre is Techno and year 1992-1999 and unplayed"); recomputed on open. `facets.ts` supplies the logic. | none |
| 4 | Comments / My Tags | Free text plus a few user tags per track, searchable; shown in the row. | none |
| 5 | Related tracks | "More like this": same label, same genre/style, nearby year, same country; no BPM or key. | none |
| 6 | Next-up / preparation queue | A short list "to play next" separate from playlists, drag to a deck. | none |
| 7 | Set export | Copy/download a played-set list with timestamps (text and CSV). | none |
| 8 | Sort by last played, play count, date added | Extra sort options in the existing picker. | none |
| 9 | Record-first view | Group tracks by release; show side/position and "load next track on this record". Vinyl-native. | none |
| 10 | Manual BPM and key columns | User-typed or tapped values, sortable and filterable; opens BPM-range and key-compatibility filters. | none |

### Policy flags
Source: `docs/research/2026-11-30/youtube-player-rules-and-decks.md`.
- Anything that makes two players audible together (decks crossfade, auto transitions): "A page or screen must not have more than one YouTube player that automatically plays content simultaneously." Existing exposure; auto-mix makes it routine.
- Hidden 320x180 players: "Embedded players must have a viewport that is at least 200px by 200px" and no overlays. Existing exposure; unchanged by any feature above.
- Recording a mix or capturing audio: "separate, isolate, or modify the audio or video components" (III.I.7). Treat as prohibited as well as impossible.
- Hot cues, loops, history, ratings, smart playlists store only times and our own tags. Not addressed by the policy text read; not legal advice.

## What would feel wrong to a DJ in the current decks code
Design review against the conventions in B above. Each item: file, what it does, convention broken.
1. **CUE keeps playing.** `src/components/decks/DeckPanel.tsx` `onCue` and `useDeck.ts` `jumpToCue` (also the `A`/`L` keys in `DecksView.tsx`): while playing, CUE seeks to the cue and calls `playVideo` again. CDJ: back cue and pause (finding 2). Also there is no press-and-hold preview (finding 3), so the button is only a click handler; and pressing CUE while paused at the cue point re-sets it to the same time instead of previewing.
2. **No cue set while playing and no cue at load.** `setCue` only runs when not playing; a DJ who hits cue on the beat during playback gets a jump instead (finding 4). Cue starts at 0 with no saved cue restored on load (`EMPTY_STATE.cue = 0`; `cue > 0` hides the marker).
3. **"Nudge" is a seek, not a pitch bend.** `DeckPanel.tsx` `NUDGE_STEP = 0.2` with `HoldButton` repeating every 120 ms; `useDeck.ts` `nudge` calls `seekTo`. At 0.2 s per 0.12 s the deck skips forward at about 1.7x with a stutter and is really SEARCH. Labelled "-" and "+" next to PLAY, which on every CDJ and controller means pitch bend (finding 8). Same for the rim wheel nudge in `Platter.tsx`. Rename them Search (rewind/forward) or cap the step to a tiny correction.
4. **Platter touch does not stop the music.** `Platter.tsx`: dragging the top spins the disc under the finger while audio keeps playing, then seeks on release. In Vinyl mode touching the platter stops playback (finding 8). The platter turns clockwise for forward time and 33 1/3 rpm = 200 degrees/s, both correct.
5. **Pitch fader direction is wrong once unlocked.** `DeckPanel.tsx` pitch input is `min -8 max 8` with `vertical-lr; direction: rtl`, so the top is +8. On CDJs and turntables (per Mixxx [12]) the slider moving down speeds up. Today it is disabled so no one is misled, but unlock it as drawn and it is inverted. Also single ±8 range with no range selector or reset (finding 9).
6. **Click on the progress bar seeks during playback.** `DeckPanel.tsx` `seekFromBar`. On the CDJ the waveform seeks "during pause or while pressing the top of the jog wheel" (finding 10); an accidental click on a live deck is a blunder. A needle-lock setting or pause-only default is the convention.
7. **No load protection.** `useDeck.ts` `load` pauses and replaces whatever is playing; the library A/B buttons and drag-drop (`DecksView.tsx` `dropOn`) act instantly. CDJ LOAD LOCK exists for exactly this (finding 10). Eject also acts at once on a playing deck.
8. **Level meters show fader position, not level.** `Mixer.tsx` `LevelBar` is fed `volA / 100`, the computed fader gain, but is labelled "Channel A level" and has `role="meter"`. DJs read a meter as signal. Rename it or draw it as a gain indicator.
9. **Master defaults to 80 and cannot add gain.** `DecksView.tsx` `INITIAL_MIXER.master: 0.8` multiplies every channel in `deckVolume`, so both decks start 20% down with the channel faders full. There is no trim, so "Master" is the only attenuator and there is no headroom to ride. Start at 100% and label the maximum honestly.
10. **Smooth crossfader is -3 dB at the centre.** `mixer.ts` `crossfadeGains` smooth curve is cos/sin: both decks are 0.707 at centre. Equal-power is defensible; many DJs expect both decks near full at centre on a "slow" blend (Mixxx offers several curves [12]). I did not verify the curve shapes of specific mixers. The Cut curve (both full at centre, edges at 10%) matches a sharp cut. Label the curves "Smooth" and "Sharp"; DJs say sharp, not cut.
11. **Time display.** `mixer.ts` `formatClock` floors, so remaining time reads one second short and the elapsed/remaining pair does not sum to the length. CDJ shows one at a time with a TIME MODE toggle (finding 10); the two readouts here are fine, but the remaining value should round up. Not verified against hardware rounding.
12. **Keyboard map.** `DecksView.tsx`: `Q` plays deck A and `P` deck B, `A`/`L` cue. Neither follows a documented DJ-software map (not looked up here) and `P` overrides the app's own playlist key; cue on a key must be hold-sensitive (keydown/keyup) to be a real CUE.
13. **Fader layout is right.** Channel faders go up for louder (`vertical-lr; direction: rtl`), crossfader A left to B right, Deck B mirrored. Keep.

## Options
- **A. CDJ-correct cue and stored cues first.** Cost small (a day; mostly `useDeck.ts`, `DeckPanel.tsx`, a per-track store). Fixes the biggest convention break; no policy cost.
- **B. Add loops, slip and history.** Cost medium; blocked on measuring seek latency. Risk: audible gaps make a feature feel worse than none.
- **C. Tap BPM and beat jump.** Cost medium; value depends on users tapping BPM for each track. Only a visual aid because sync is impossible.
- **D. Auto transitions.** Cost small; policy exposure grows (two players audible).
- **E. Crate-side ratings, colours, played, smart playlists.** Cost small to medium; no policy cost; most value per hour.

## Recommendation
Do A and E first; they fix the one hard convention break and add the library features DJs use daily, with no new risk. Then measure seek latency (open question 1) before deciding on B. Treat D as a product decision, not a build task, because of the simultaneous-play sentence. Hold C until A, E and B exist. Do not promise sync, EQ, key lock, waveforms, headphone cue or recording; none can be built on the iframe engine. This changes if a working direct-audio path appears (then EQ, filters, fine pitch and a waveform become possible) or if YouTube clears simultaneous or hidden playback in writing.

## Not verified / open questions
1. Seek latency: from `seekTo(t, true)` on a playing, buffered video to audible audio, and on an unbuffered position. Measure with a click track video on desktop Chrome, Firefox, Safari. Decides loops, slip and hot-cue feel. The 0-100 ms detection error is arithmetic from the poll rate; the latency is unknown.
2. `getCurrentTime()` update granularity while playing (I assumed it is finer than 100 ms; not confirmed).
3. Intelligent Playlist rule fields in rekordbox, Smart Crate fields in Serato, and Engine smartlist rules: the manual text was not extracted or the page was blocked [10, 11, 15]. Only snippets.
4. Serato cue/loop/slip/History articles and the djay manual pages: only search snippets [14, 16, 23].
5. Traktor Flux, preparation list, Cruise details and recording: heading-only text [19].
6. Which end of a CDJ tempo slider is "+": the CDJ-3000 manual does not say; only Mixxx's statement about "turntables and CDJs" [12].
7. Whether `setVolume` is perceptually or linearly scaled, and whether the iPhone ignores it (see the 2026-11-30 file).
8. Any DJ keyboard-shortcut conventions (rekordbox, Serato, Traktor default maps) were not looked up.
