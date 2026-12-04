# What the 2026-11-30 research round decided

- Date: 2026-11-30
- Scope: synthesis of the seven research files in this folder. No new lookups except the two code checks logged below.
- Check again by: when any of the seven files passes its own date.

## Short answer
Covers are slow because of what we ask for, not because nothing caches them: the app loads the 600px image (about 69 KB) into 40px rows when Discogs hands us a 150px one (about 3 KB), and gives the browser no size or priority hints. Discogs' image host already tells browsers to keep images for a year, so the browser cache does the caching; a service-worker image cache would be counter-productive there because the host sends no CORS headers. The larger waste is data: every change writes the whole library back to the cloud. SoundCloud mixes can be added through SoundCloud's own widget with fast, cacheable artwork, but without pitch and with limits on what may be stored. There is no public direct-audio source any more; pitch needs a private yt-dlp box on a home connection, which breaches YouTube's terms. YouTube's policy text also conflicts with keeping the player hidden, which has been true of the whole app from the start, not only the decks.

## Lookup log
| # | Looked up | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | `src/components/MobilePlayer.tsx` 512-532 | file | The persistence effect upserts every non-demo track 500 ms after any change to `discogsTracks`; there is no diff | verified |
| 2 | `src/lib/csvParser.ts` 85; `src/hooks/useCsvTrackExpander.ts` 102; `MobilePlayer.tsx` 398-412 | file | CSV placeholders are `csv-<source>-<releaseId>`; expanded tracks are `<source>-<releaseId>-<position>`. The audit's "CSV users re-expand on every visit" follows from the code but was not observed running | unverified (read, not run) |
| 3 | The seven files in this folder | files | See `../INDEX.md` | as stated in each |

## Findings
1. **List rows use an image 23 times heavier than needed.** 68,934 bytes (600px) against 3,048 bytes (150px), measured on one release. [discogs-image-cdn 5, 6; audit finding 1]
2. **The browser cache is already the image cache.** `Cache-Control: public, max-age=31536000` on `i.discogs.com`. [discogs-image-cdn 5]
3. **A service-worker cache for Discogs covers is the wrong tool.** No CORS headers, so responses are opaque and Chrome charges about 7 MB of quota for each. [browser-image-caching; discogs-image-cdn]
4. **Re-hosting or proxy-caching Discogs images runs into their API terms** (Restricted Data; no storing longer than necessary). [discogs-image-cdn; image-proxy-options]
5. **Every library change rewrites the whole library** to `track-cache` (about five calls for 2,400 rows). [1]
6. **SoundCloud works through the widget and key-less oEmbed.** Two widgets can play at once; no playback rate. Artwork host: one-year cache and CORS `*`, so a service-worker cache would be clean there. The API terms forbid persistent storage of titles and images and a combined "SoundCloud with YouTube" experience; their reach over widget and oEmbed use is not stated. [soundcloud-mixes]
7. **No public direct-audio route.** A private yt-dlp resolver plus byte proxy on a home connection is the only technical route and breaches YouTube's terms. [direct-audio-sources]
8. **YouTube policy.** 200x200 minimum, no obscuring, no separating audio from video. The multiple-player sentence is about players that play automatically; the decks start on a button press, so my reading is that it is not directly hit, but that is an interpretation, not a ruling. [youtube-player-rules-and-decks]

## Options
- **Images, no new service (recommended):** thumbs in rows, size and priority attributes, preconnect, preload the next cover, fix the error fallback. Client only.
- **Images, with a layer:** Vercel Image Optimization later, only if measured bytes still matter.
- **Loading:** save only changed rows; skip re-expansion when per-track rows are cached; stop downloading unused cover columns.
- **SoundCloud:** paste-a-URL "Mixes" area using the widget; store only the URL and a label; fetch title and artwork per session.
- **Pitch:** private home resolver experiment (one hour to prove or kill), or stay iframe-only.
- **YouTube policy:** accept the risk for a personal app, or show each player visibly at 200x200 or more.

## Recommendation
Order of work:
1. Loading fixes: dirty-row saves, no re-expansion, trimmed cover columns. Measure a returning load before and after.
2. Image fixes: 150px in rows, attributes, preconnect, next-cover preload, error fallback.
3. SoundCloud Mixes, smallest version, once the owner answers the questions in `soundcloud-mixes.md`.
4. App-shell service worker and a real web manifest (install and offline), separate from image caching.
5. Pitch: only if the owner runs the home experiment and accepts the terms exposure.
What would change this: a returning-load measurement that contradicts findings 5 or the CSV claim; a written answer from Discogs or SoundCloud about storing content.

## Not verified / open questions
- No returning-user load was watched in a browser network panel; finding 5 is from the code, the CSV claim likewise.
- Whether an installed iPhone home-screen app shares Safari's HTTP image cache.
- Whether SoundCloud's API terms apply to widget and oEmbed use; whether iOS keeps the widget playing on the lock screen.
- Whether a home connection passes YouTube's bot check reliably (the experiment in `direct-audio-sources.md`).
- Whether YouTube would accept a hidden player; only YouTube can answer.
