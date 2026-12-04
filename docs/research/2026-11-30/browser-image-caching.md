# How should a React + Vite app cache third-party record cover images so repeat visits show them instantly and scrolling stays smooth?

- Date: 2026-11-30
- Scope: Browser HTTP cache behaviour (partitioning, memory vs disk), Service Worker + Cache API with Workbox for cross-origin images, opaque-response quota padding, iOS Safari/home-screen storage, Vite PWA setup, `<img>` attributes, placeholders, and image-byte storage. Read from MDN, web.dev, Chrome developer docs, Workbox docs, WebKit blog, vite-plugin-pwa docs, plus search summaries. Not measured on a device. No browser was run. The project's own code was not read.
- Check again by: 2027-05-31 (Safari storage rules, Chrome thresholds and Workbox APIs change between releases)

## Short answer
Start with the cheapest win: make the image host send long `Cache-Control` headers and request the smallest CDN variant that fits (about 120px for a 40px thumbnail at 3x), with explicit `width`/`height` and `decoding="async"`. The browser's own HTTP cache already keeps these images across visits, but it is partitioned by top-level site and frame site, and it is not shared with the Safari tab on iOS. For guaranteed offline-ish persistence, add a Workbox `CacheFirst` route for the image host with `ExpirationPlugin` (`maxEntries`, `maxAgeSeconds`, `purgeOnQuotaError: true`). Prefer CORS-enabled responses (`crossorigin="anonymous"`) so the cache holds real bytes, not opaque responses that Chrome counts as about 7 MB of quota each. Placeholders for 40px thumbnails are not worth their cost; a solid background colour plus a fade on `decode()` is enough.

## Lookup log
| # | Looked up (search query, URL, file path or command) | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | Read `/home/user/discogs-stream/docs/research/README.md` | local file | Format rules; says to read `INDEX.md` first | verified |
| 2 | ToolSearch `select:WebSearch,WebFetch` | tool loader | Loaded WebSearch and WebFetch | verified |
| 3 | Read `/home/user/discogs-stream/docs/research/INDEX.md` | local file | **Dead end: file does not exist.** Nothing to reuse; no prior entry checked | n/a |
| 4 | `ls docs/research` | local shell | Folder has `README.md`, `decks.md`, `filters.md`, `playlist-editors.md`; no `2026-11-30` folder before this task (created for this file) | verified |
| 5 | WebSearch "HTTP cache partitioning double-keyed cache top-level site frame site image" | search | Chrome keys on top-level + frame site; Safari on top-frame site; Firefox status disputed | reported |
| 6 | WebFetch developer.chrome.com/docs/http-cache-partitioning | Chrome blog | NIK = top-level site + frame site; same-site iframe can hit; +3.6% miss rate; +4% bytes from network; per-browser key forms | verified |
| 7 | WebSearch "Chrome opaque response padding 7MB storage quota no-cors cache" | search | Opaque responses padded to about 7 MB quota each (Workbox docs) | reported |
| 8 | WebSearch "WebKit storage policy updates 7-day cap script-writable storage home screen web app exempt" | search | Mostly 2020-2022 bug threads; Home Screen apps have own counter | reported |
| 9 | WebFetch webkit.org/blog/10218/updates-to-storage-policy | WebKit blog | 7-day cap on script-writable storage; Home Screen apps have their own counter | verified |
| 10 | WebFetch developer.chrome.com/docs/workbox/understanding-storage-quota | Workbox docs | "around 7 megabytes" per opaque response; `purgeOnQuotaError` default `false`, recommended `true` | verified |
| 11 | WebFetch developer.chrome.com/docs/workbox/caching-strategies-overview | Workbox docs | Strategy descriptions (CacheFirst, StaleWhileRevalidate, etc.) | verified |
| 12 | WebFetch developer.chrome.com/docs/workbox/modules/workbox-expiration | Workbox docs | Option names; no defaults shown; `maxEntries` "normally a good idea" (via row 10 page) | verified (partial) |
| 13 | WebFetch developer.chrome.com/docs/workbox/modules/workbox-cacheable-response | Workbox docs | Default: staleWhileRevalidate/networkFirst accept status 0 or 200; cacheFirst accepts 200 only | verified |
| 14 | WebFetch web.dev/articles/browser-level-lazy-loading | web.dev | **Dead end: HTTP 404** | n/a |
| 15 | WebFetch web.dev/articles/fetch-priority | web.dev | `fetchpriority` high/low/auto wording | verified |
| 16 | WebFetch developer.mozilla.org ... HTMLImageElement/decode | MDN | `decode()` resolves when decoded; `EncodingError` cases | verified |
| 17 | WebFetch developer.mozilla.org ... Lazy_loading guide | MDN | No numeric threshold given | verified |
| 18 | WebFetch vite-pwa-org.netlify.app/guide/ | vite-plugin-pwa docs | Example `registerType: 'autoUpdate'`; pre-0.12.2 skipWaiting/clientsClaim fix | verified (partial) |
| 19 | WebFetch vite-pwa-org.netlify.app/workbox/generate-sw | vite-plugin-pwa docs | No image-host example; Google Fonts `runtimeCaching` example (CacheFirst, maxEntries 10, maxAgeSeconds 365 days, statuses [0, 200]) | verified (partial) |
| 20 | WebSearch "ThumbHash vs BlurHash placeholder size bytes decode cost comparison" | search | ThumbHash ~25-35 bytes, BlurHash ~20-30; no head-to-head benchmark found | reported |
| 21 | WebFetch developer.mozilla.org ... Elements/img | MDN | `loading` eager/lazy; `decoding` sync/async/auto; `fetchpriority` high/low/auto | verified |
| 22 | WebSearch "WebKit storage quota Cache API origin quota Safari iOS" | search | MDN: about 60% of disk per origin (browser apps), 15% (other embedders), since iOS 17 / Safari 17 | reported |
| 23 | WebSearch "iOS Safari memory limit decoded images tab crash" | search | Anecdotal crash reports (about 20 parallel decodes; 1000 object URLs); no Apple figure | reported |
| 24 | WebFetch web.dev/articles/content-visibility | web.dev | `auto` adds layout/style/paint containment; `contain-intrinsic-size` placeholder | verified |
| 25 | WebSearch "Chrome lazy loading images distance threshold 1250px 2500px 4G" | search | 4G threshold 1250px; slow connections 2500px; hardcoded; Chrome 79+ | reported |
| 26 | WebFetch developer.chrome.com/docs/performance/loading/lazy-images | Chrome docs | **Dead end: HTTP 404** | n/a |

## Findings

1. Chrome keys the HTTP cache by top-level site plus current-frame site ("composed of the top-level site and the current-frame site") [6]. The app shell on its own origin with the CDN image as a third party therefore gets a stable key across visits to the same app. An iframe on the same site can reuse the top-level cache [6].
2. Partitioning costs little: about 3.6% higher overall cache miss rate and about 4% more bytes from network, per Chrome's measurement [6].
3. Safari keys on top-level eTLD+1 only; Firefox was "planning to implement", and its current state is disputed [5, 6].
4. Home Screen web apps "are not part of Safari and thus have their own counter of days of use" [9]. Treat the installed app as a separate storage context. Whether its HTTP cache is also separate from the Safari tab is not confirmed (see Open questions).
5. The 7-day cap applies to script-writable storage, which the WebKit post lists as including "Service Worker registrations and cache" [9]. The post says Home Screen app days "will match actual use of the web application which resets the timer" [9]. A 2022 WebKit bug summary says the cap is not applied to HTML storage of a Home Screen app's main domain [8, reported].
6. Quota on iOS: a standalone Home Screen app has "the same origin quota and overall quota" as the browser app [22, reported]. MDN gives about 60% of total disk per origin for WebKit browser apps and about 15% for other embedders, from iOS 17 / Safari 17 [22, reported; not checked against WebKit].
7. Opaque responses (status 0, cross-origin with no CORS) are padded: "even an opaque response of a few kilobytes will end up contributing around 7 megabytes" toward quota [10]. Calculation: 1000 cached opaque covers = about 7 GB of quota accounting, however small the real files are [10, derived].
8. Workbox defaults for `cacheableResponse`: staleWhileRevalidate and networkFirst accept status 0 or 200; cacheFirst accepts only 200 [13]. So a `CacheFirst` image route stores nothing opaque unless `statuses: [0, 200]` is set explicitly. Setting it is the main way to end up with padded entries.
9. `purgeOnQuotaError` defaults to `false`; Workbox recommends `true` [10]. `maxEntries` is "normally a good idea" [10]. `maxAgeSeconds` "is most useful when you know that there's an upper limit on freshness" [10].
10. `fetchpriority` is a hint: `high` for the LCP or critical image, `auto` by default [15, 21].
11. `decoding="async"` means the next paint does not wait for decode [21]. `img.decode()` resolves when the image is decoded and ready to insert, and it does not start the load by itself. It rejects with `EncodingError` on request failure, a changed `src`, or corrupt data [16].
12. Chrome's lazy-load distance is hardcoded: 1250px on fast connections, 2500px on slow ones, with 3G-and-below as the slow case [25, reported]. With the virtualizer mounting only about 22 rows, lazy loading for 40px thumbnails saves little; the 300px playing-record image should be eager with `fetchpriority="high"` [21, 15].
13. Memory: a reported iOS Safari crash after about 20 parallel decodes, and a crash after about 1000 object URLs in a long SPA tab [23, reported]. Decoded size is width x height x 4 bytes. A 40px cover is about 6.4 KB decoded (calculation); 1000 of them is about 6.4 MB. A 600px source decoded at full size is about 1.44 MB each (calculation), so 1000 of those is about 1.44 GB. Requesting small variants matters more than any cache trick.
14. `content-visibility: auto` adds layout, style and paint containment and uses `contain-intrinsic-size` as a placeholder [24]. Virtualised rows are already absolutely positioned and unmounted off-screen, so the benefit is likely small (judgement, not measured).
15. ThumbHash is about 25-35 bytes and BlurHash about 20-30 bytes; both are small, and no reliable head-to-head decode benchmark was found [20, reported].

## Options

**A. Better HTTP caching on the image host (no code).** Serve covers with `Cache-Control: public, max-age=31536000, immutable` if the URL is content-addressed. The browser then caches them with no code. Cost: none in app code. Needs: control over the CDN headers. Limits: partitioned and not shared with a Safari tab on iOS; repeat-visit reuse depends on the browser keeping the entry.

**B. Smaller images.** Request the CDN's smallest variant that fits (about 120px for a 40px thumbnail at 3x DPR), via `srcset`/`sizes` or a URL resize parameter. Cost: low. Needs: the CDN to resize or to offer a thumbnail size. This is the single biggest factor for memory and scrolling.

**C. Workbox runtime caching for the image host.** `CacheFirst` with `ExpirationPlugin` (`maxEntries`, `maxAgeSeconds`, `purgeOnQuotaError: true`) and `cacheableResponse` set to `statuses: [200]` for CORS responses. Cost: a service worker to maintain, plus update risk (see Options D). Needs: CORS headers (`Access-Control-Allow-Origin`) on the CDN, and `crossorigin="anonymous"` on the `<img>`.

**D. Vite PWA via `vite-plugin-pwa`.** `generateSW` with `runtimeCaching` for the image host and `registerType: 'autoUpdate'` [18]. The pre-0.12.2 plugin needed `skipWaiting`/`clientsClaim` fixes [18]. Risk: a new service worker taking over while the page is open can mix old and new hashed chunks; a reload prompt (`prompt` mode) avoids that. The specific trade-off was not confirmed from Workbox docs in this session (judgement).

**E. Opaque responses (no CORS).** Works without CDN changes, but each entry counts about 7 MB of quota [10]. Limit with a small `maxEntries` and never cache more than a few hundred. Not recommended if CORS can be enabled.

**F. IndexedDB or Cache API bytes you manage yourself.** Store decoded-size-limited blobs keyed by URL. Cost: more code and eviction logic. Gain over option C is small unless you need full control; both hit the same origin quota on iOS [22].

**G. Placeholders.** A solid colour per record (from stored dominant colour, if available), or no placeholder at all, with an opacity fade (`transition: opacity`) on the `load` or `decode()` result. BlurHash/ThumbHash cost a per-image payload (about 20-35 bytes, plus a decode step per row) and add little at 40px [20].

## Recommendation
Do A and B first, then C with CORS, in this order:
1. Set `width`/`height` on every cover, `decoding="async"` on rows, and `fetchpriority="high"` only on the playing-record image.
2. Request the smallest CDN size that fits each slot (about 120px for 40px at 3x; about 600px for 300px at 2x).
3. Serve CORS headers from the CDN and add `crossorigin="anonymous"`, then add a `CacheFirst` Workbox route for the image host with `statuses: [200]`, `maxEntries` in the low thousands, `maxAgeSeconds` of about 30 days, and `purgeOnQuotaError: true`.
4. Skip BlurHash/ThumbHash. Use a fade on load.

What would change this: if the CDN cannot send CORS headers, option E is the only service-worker route, and it should be kept small or dropped. If the app is used mainly from the home-screen app on iOS, check whether that app keeps its own HTTP cache separately from Safari (see below), because that decides whether a service worker is needed at all.

## Not verified / open questions
- Whether a Home Screen web app's HTTP cache is separate from Safari's. The WebKit post confirms separate day counters [9], not the HTTP cache. Test on a device: visit in Safari, add to Home Screen, then compare load times.
- Whether a `crossorigin="anonymous"` request and a no-cors request use separate HTTP cache entries (judgement; not confirmed in any source read here). Test before relying on a migration from opaque to CORS caching.
- The exact Chrome quota-padding number (about 7 MB) is from the Workbox page and secondary summaries; the figure is a quota-accounting value, not real disk use [7, 10]. Confirm on Chrome DevTools > Application > Storage.
- MDN's 60% / 15% quota figures [22] were not confirmed against WebKit's current docs.
- Chrome's lazy distances (1250px / 2500px) come from a secondary source [25] and the official lazy-loading article returned 404 (row 14).
- Safari memory limits: no Apple figure found. Anecdotal reports only [23]. Measure with the target device and a list of 1000+ rows.
- The vite-plugin-pwa `generateSW` default and the `skipWaiting` / `clientsClaim` trade-off with `autoUpdate` were not fully confirmed from the docs pages read (rows 18, 19).
- Whether `content-visibility` helps the virtualised list is unmeasured (judgement).
