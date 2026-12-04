# Is there a dependable, hobby-scale way to get a direct, CORS-usable audio stream for a YouTube video id in late 2026, and if not, how else can the app get pitch control?

- Date: 2026-11-30
- Scope: why public Invidious/Piped fail; self-hosting yt-dlp (IP reputation, PO tokens, cookies, hosts, cost); whether googlevideo URLs work in a cross-origin `<audio>` and Web Audio; extraction-free routes (iframe rates, tab capture, extension, local files, other catalogues, iPhone); YouTube terms exposure. Not looked at: paid hosted extraction APIs (only noted), Spotify/Apple catalogues, legal advice. Probes ran through a shared egress proxy from a datacenter-like address, so "blocked" results describe that vantage point only.
- Check again by: 2026-12-31 (YouTube countermeasures and instance lists change within weeks)

## Short answer
No public route works today: of the Invidious API instances I could reach, every one answered 403, and the public list is down to 4 clearnet hosts of which 1 even advertises an API. A self-hosted yt-dlp is the only technical route, and its success depends almost entirely on the IP it runs from: from this datacenter-like address 1 of 3 test videos extracted and 2 hit "Sign in to confirm you're not a bot". A residential IP (a home machine) is the cheapest credible host (reported, not yet measured for this project). googlevideo audio URLs play in a plain cross-origin `<audio src>` but send no CORS header to arbitrary origins, so Web Audio (EQ) needs the bytes proxied through your own server, which can add the header. All extraction routes breach YouTube's terms (separating audio, downloading, automated access); the iframe-only path does not, except for hidden players. Recommendation: a one-hour experiment with a home-machine resolver and byte proxy for the owner's own devices only; if it fails, accept iframe-only pitch limits.

## Lookup log
| # | Looked up | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | Read docs/research/README.md | repo | Required file format; log every lookup; no project names in queries | verified |
| 2 | Read supabase/functions/invidious-audio/index.ts | repo | Races 5 Invidious (`local=true`) then 3 Piped hosts, 4s timeout each, returns instance-relative proxied URL | verified |
| 3 | Read supabase/functions/yt-dlp-audio/index.ts | repo | `Deno.Command('yt-dlp')`; returns 501 `yt_dlp_unavailable` when no subprocess | verified |
| 4 | Read src/hooks/useDirectAudio.ts | repo | Asks both functions at once, `Promise.any`, returns first `audioUrl` | verified |
| 5 | Read src/components/DirectAudioPlayer.tsx | repo | Plain `<audio>`, no `crossOrigin`, `preservesPitch=false`; no Web Audio graph here | verified |
| 6 | Grep FUTURE.md for direct audio / pitch | repo | Section "answered 2026-11-30: it does not work"; roadmap A6 = find a source; Decks pitch blocked on A6 | verified |
| 7 | Grep memorystate.md | repo | Logs 2026-11-30 00:03 UTC: every `invidious-audio` call 502; both functions `verify_jwt` true | verified |
| 8 | ls docs/research, public, src/components/panel; cat public/manifest.json | repo | MV3 extension, side panel, permissions sidePanel/storage/tabs/activeTab; no `tabCapture` | verified |
| 9 | ls docs/research/2026-11-30; FUTURE.md lines 56-72; grep capture APIs; usePitch | repo | Folder empty; no `tabCapture`/`getDisplayMedia`/`createMediaElementSource` anywhere in src; no INDEX.md exists yet | verified |
| 10 | Load WebSearch/WebFetch tool schemas | tooling | Tools available | verified |
| 11 | curl api.invidious.io/instances.json | public API | HTTP 200, list returned | verified |
| 12 | curl Piped docs public-instances.md (raw GitHub) | docs | Lists about 15 Piped API hosts incl. kavin.rocks, adminforge.de, reallyaweso.me | verified |
| 13 | Search: yt-dlp PO token guide datacenter IP sign in to confirm 2026 | web | Wiki recommends a PO-token provider plugin; bgutil warns tokens do not guarantee a bypass; datacenter IPs flagged | reported |
| 14 | Search: Invidious public instances shutting down 2026 companion | web | Only 2023-24 coverage; docs say public list is short and require rotating IPs | reported |
| 15 | Parse instances.json | measured | 10 entries: 4 clearnet, rest onion/i2p/ygg; only `yt.chocolatemoo53.com` has `api:true, cors:true`; yewtu.be, invidious.f5.si, iv.melmac.space are not on the list | verified |
| 16 | curl `/streams/dQw4w9WgXcQ` on 6 Piped hosts (1 request each) | measured | kavin.rocks timeout; leptons 502 "error code: 502"; nosebs, piped.yt, drgns: CONNECT 502; adminforge 301. Inconclusive: some failures may be the egress proxy, not the host | verified (partly inconclusive) |
| 17 | curl `/api/v1/videos/dQw4w9WgXcQ?local=true` on 5 Invidious hosts | measured | chocolatemoo53 403 "forbidden"; nadeko 403 "Endpoint disabled"; nerdvpn 403 `{"error":"access_denied"}`; yewtu.be 403 openresty; tiekoetter 403 | verified |
| 18 | Read /root/.ccr/README.md | env doc | Egress goes through a policy proxy; explains CONNECT failures | verified |
| 19 | Fetch yt-dlp wiki PO-Token-Guide | official wiki | Per-client table: `web`, `mweb`, `web_music`, `web_creator` need GVS token; `tv`, `web_embedded` (embeddable only), `android_vr` do not; most tokens bound to the video id; no mention of datacenter IPs | verified |
| 20 | Fetch docs.invidious.io/instances | official docs | "The list of public instances is short due to the recent YouTube issues"; rule 15 requires rotating IPs | verified |
| 21 | Fetch yt-dlp wiki Extractors (YouTube) | official wiki | Account use risks a ban "(temporarily or permanently)"; default clients avoid PO tokens | verified |
| 22 | Search: yt-dlp blocked on cloud server VPS Hetzner AWS Fly Railway residential proxy | web | Mostly vendor blogs: IP reputation decides, residential proxy is the usual fix, datacenter proxies/VPNs do not help | reported |
| 23 | Search: yt-dlp EJS JavaScript runtime deno | web | JS runtime (deno default) plus yt-dlp-ejs needed since 2025.11.12; without it YouTube support "deprecated" | reported |
| 24 | Search: googlevideo CORS audio element IP bound expire | web | `expire` and `ip` params; no authoritative CORS statement found | reported |
| 25 | which yt-dlp/deno/node; PyPI yt-dlp version | measured | No yt-dlp or deno installed; node 22 present; latest yt-dlp 2026.11.23 | verified |
| 26 | Fetch ytdlp.org/guides/run-yt-dlp-server | guide (vendor-adjacent) | AWS/GCP/Hetzner/most VPS ranges treated as bot traffic; weekly `yt-dlp -U`; residential proxy "at real per-GB cost" | reported |
| 27 | Fetch gist on googlevideo IP binding | community gist | Same URL loads without redirect only inside the same /48 IPv6 subnet; other IP changes force a new player request | reported |
| 28 | pip install yt-dlp in a scratch venv; `yt-dlp -F` on dQw4w9WgXcQ | measured | Worked: audio-only itags 139/140 (m4a, 130k), 249/250/251 (webm). Warnings: HTTP 429 on watch page, no JS runtime | verified |
| 29 | `yt-dlp -f bestaudio[ext=m4a] -g` | measured | URL on `*.googlevideo.com`, params `expire` (about 6 h out), `ip`, `mime=audio/mp4`, `clen=3449447`, client `c=VISIONOS` | verified |
| 30 | curl that URL: GET Range + Origin, and OPTIONS preflight | measured | First hop 302 (Vary: Origin, Cross-Origin-Resource-Policy: cross-origin); OPTIONS 400; no `Access-Control-Allow-Origin` | verified |
| 31 | curl -L with Origin: example host and Range 0-4095 | measured | 206, `Content-Range: bytes 0-4095/3449447`, `Accept-Ranges: bytes`, still no ACAO header | verified |
| 32 | Same with Origin youtube.com and music.youtube.com | measured | ACAO echoed only for those two origins (plus `Allow-Credentials: true`) | verified |
| 33 | Search: IFrame getAvailablePlaybackRates fine granularity | web | Only revision-history pages; no rate list | reported |
| 34 | Search: YouTube API developer policies separate audio/background | web | Points to developer-policies page | reported |
| 35 | Fetch developers.google.com/youtube/terms/developer-policies | official | III.E.1.a no download/cache/store; III.I.7 no separating audio/video; III.I.9 no background player; III.I.14 no access except via API; III.J.3 suspension/termination | verified |
| 36 | Fetch youtube.com/t/terms | official | No access/download except as authorised; no "automated means"; no circumvention; may "suspend or terminate your Google account or your access" | verified |
| 37 | Fetch IFrame API reference | official | `setPlaybackRate` rounds "down to the nearest supported value in the direction of 1"; rates "may include" 0.25, 0.5, 1, 1.5, 2; nothing on background play | verified |
| 38 | Search: residential proxy price per GB 2026 | web (vendor blogs) | About $1/GB cheapest pay-as-you-go (DataImpulse self-report); $4-8/GB mainstream | reported |
| 39 | Search: Invidious companion po token datacenter | web | Companion makes PO tokens; Railway guide says datacenter IPs blocked | reported |
| 40 | Search: Piped sign in to confirm 2026 | web | Issue #2809 (proxy 403s); no 2026 maintainer statement found | reported |
| 41 | Fetch docs.invidious.io/youtube-errors-explained | official | "It is known that YouTube block datacenter and VPN IP addresses"; fixes "do not guarantee" recovery | verified |
| 42 | Fetch Piped issue #2809 | GitHub | Open since 2023; stream proxy 403s; cause hypothesised as IP bans for heavy proxying; audio-only sometimes worked | verified |
| 43 | Fetch railway.com/deploy/invidious | host docs | "YouTube blocks Railway's datacenter IPs"; set `PROXY` on Companion; "Datacenter proxies will be blocked the same way" | verified |
| 44 | Search: getDisplayMedia audio Safari iOS | web | iOS Safari lacks `getDisplayMedia`; WebKit bug open | reported |
| 45 | Search: chrome.tabCapture MV3 | web | Needs user gesture; MV3 uses service worker stream id + offscreen document | reported |
| 46 | Search: createMediaElementSource cross-origin silence | web | Cross-origin element without CORS outputs silence; `crossorigin="anonymous"` plus matching ACAO needed | reported |
| 47 | Read PitchSlider.tsx; ls repo; grep extension files | repo | Extension is a Discogs-page content script plus side panel; `src/background/service-worker.ts` exists | verified |
| 48 | Fetch Chrome tabCapture reference | official | Gesture like `activeTab`; capture silences the tab unless re-routed through an AudioContext; stream ids single-use, expire in seconds | verified |
| 49 | Fetch caniuse getDisplayMedia audio support | caniuse | Chrome desktop 74+ yes; Safari macOS and iOS no; Chrome Android no; Firefox no | verified |
| 50 | Search: Fly.io pricing 2026 | web | shared-cpu-1x 256 MB $2.19/mo (pricing update 2026-10-01); egress $0.02/GB NA/EU; free allowance disputed | reported |
| 51 | Search: Cloudflare Containers pricing | web | Needs $5/mo Workers Paid; egress $0.025/GB NA/EU with 1 TB included; no data on YouTube blocking | reported |
| 52 | Search: yt-dlp on Raspberry Pi behind a tunnel, residential IP | web | Dead end: nothing on this setup; only that aarch64 builds exist | unverified |
| 53 | Search: Internet Archive audio CORS | web | Dead end: no official CORS statement; indirect hints only | unverified |
| 54 | Search: SoundCloud API registration 2026 | web | Self-serve keys reopened May 2026 for Artist Pro subscribers; nothing on stream access | reported |
| 55 | Search: Bandcamp API streaming | web | Official API limited to labels/partners; 128 kbps mp3 URLs only via undocumented endpoints | reported |
| 56 | Search: Cloudflare Tunnel terms audio streaming | web | Old "section 2.8" removed; docs still allow action on video or "disproportionate" large files on free plans; staff answers inconsistent | reported |
| 57 | Fetch bgutil-ytdlp-pot-provider README | project docs | "does not guarantee bypassing 403 errors or bot checks"; "does not bypass IP-based login restrictions"; errors "common on datacenter IPs"; needs yt-dlp 2025.05.22+, Node 22+ or Deno 2+ | verified |
| 58 | Search: iOS Safari preservesPitch playbackRate | web | Unprefixed `preservesPitch` on iOS Safari since 17.2; WebKit bugs on pitch handling when element feeds an AudioContext | reported |
| 59 | `yt-dlp --js-runtimes node -g` on 9bZkp7q19f0 and kJQP7kiw5Fk | measured | 9bZkp7q19f0: "Sign in to confirm you're not a bot"; kJQP7kiw5Fk: "This video is not available" (429 on watch page both) | verified |
| 60 | Wrote a 25-line Node proxy in the scratchpad, ran it, curl with Range, Origin, preflight, bad id | measured | 206 with `Content-Range`, `access-control-allow-origin: *`, `audio/mp4`; preflight 204; bad id 400 | verified |

## Findings
1. The public pool has collapsed. The official list has 10 entries, 4 on clearnet; only `yt.chocolatemoo53.com` advertises `api:true` [11, 15, 20]. Probed today: all five Invidious hosts returned 403, two with explicit text ("Endpoint disabled", `access_denied`) [17]. The six Piped hosts tried gave a timeout, 502s, a CONNECT failure or a redirect; they are inconclusive because the egress proxy may be involved [16]. Invidious's own rule for listing says public instances "MUST use a system that rotates the IP addresses" [20], and its docs say "YouTube block datacenter and VPN IP addresses" [41].
2. Piped's stream proxy is the known weak point: issue #2809 has been open since 2023 with `/videoplayback` 403s, attributed to YouTube banning IPs that proxy heavily [42]. No 2026 maintainer fix was found [40].
3. Expected lifetime of any public instance: weeks to months, and an instance that works from a residential or rotating IP will not necessarily work for Supabase's datacenter ranges. I could not find any instance answering API requests from a datacenter IP today [15-17]. Treat the public tier as dead for planning.
4. YouTube now gates formats by PO token for most clients; `tv`, `web_embedded` (embeddable videos only) and `android_vr` do not need one [19]. A token does not fix an IP flag: "does not bypass IP-based login restrictions" and bot checks are "common on datacenter IPs" [57]. yt-dlp needs a JS runtime (deno by default) plus the EJS component for YouTube [23].
5. IP reputation is the deciding factor. From this datacenter-like address, one run of yt-dlp worked (via a fallback client, after a 429 on the watch page) and two failed, one with the bot check [28, 29, 59]. Hosting guides say AWS, GCP, Hetzner and most VPS ranges are treated as bot traffic [26], Railway documents the same for its range [43]. This is anecdote at n=3, not a rate.
6. Cookies are a risky patch: the wiki warns of account bans "(temporarily or permanently)" [21]; guides say cookies are invalidated faster from datacenter IPs [22, 26]. Use none, or a throwaway account.
7. Upkeep: guides run `yt-dlp -U` weekly and call a months-old image "the most common cause" of breakage [26]. Expect to touch it every few weeks.
8. Stream URLs: the googlevideo audio URL carries `expire` (about 6 h) and the extractor's `ip` [29]. Reported: it only loads from the same IP (or /48 IPv6 subnet) that extracted it [24, 27], so returning the raw URL to a listener on another network will fail, which matches the existing code comment. I did not test a second IP.
9. CORS: the URL answers 206 with `Accept-Ranges: bytes` and `Cross-Origin-Resource-Policy: cross-origin`, but sends `Access-Control-Allow-Origin` only to YouTube's own origins, not to an arbitrary one [30-32]. So a plain `<audio src>` with no `crossorigin` attribute should play, while `crossorigin="anonymous"` would fail and `createMediaElementSource` would output silence [46]. EQ and any Web Audio processing therefore need the bytes served by your own host with `Access-Control-Allow-Origin`. A 25-line proxy doing exactly that worked locally [60].
10. Bandwidth: itag 140 is 130 kbps, so about 1 MB per minute and about 60 MB per listener-hour [28]. At $1/GB residential that is about $0.06 per listener-hour if audio bytes go through a proxy; extraction itself is small. Because the URL is IP-bound (finding 8), a cloud host streaming bytes must fetch them through the same proxy IP that extracted them.
11. The iframe API cannot do varispeed: unsupported rates round "in the direction of 1" and the documented set is coarse [37]. The repo already encodes this [6].
12. Tab capture: Chrome desktop only. `getDisplayMedia` audio is unsupported on Safari (macOS and iOS), Chrome Android and Firefox [49]. `chrome.tabCapture` needs the `tabCapture` permission (absent from the manifest [8]) and a user gesture, and silences the tab unless re-routed [48]. A live capture runs in real time, so it can shift pitch (with a pitch-shifting worklet and added latency) and EQ, but cannot speed a record up like a turntable; no scratch.
13. iPhone: `preservesPitch` exists on iOS Safari from 17.2 [58], so a direct `<audio>` pitch fader can work there, but pitch behaviour when the element feeds an AudioContext has open WebKit bugs [58]. Capture routes (finding 12) do not exist on iPhone.
14. Other catalogues: Bandcamp has no public streaming API (128 kbps via undocumented endpoints) [55]; SoundCloud self-serve keys are for Artist Pro subscribers as of May 2026 [54]; Internet Archive CORS is unconfirmed [53]. None covers a Discogs collection.
15. Terms. YouTube API policies forbid separating audio from video (III.I.7), downloading or caching (III.E.1.a), background players "not displayed in the page, tab, or screen that the user is viewing" (III.I.9), and using any technology other than the API to retrieve data (III.I.14); non-compliance can lead to suspension or termination (III.J.3) [35]. The Terms of Service bar automated access, downloads and circumvention, and allow account or access termination [36]. Cloudflare's free-plan terms can act on disproportionate video or large-file traffic through a Tunnel [56]. This is a plain reading, not legal advice.

## Options
| Route | Phone? | Monthly cost | Reliability outlook | Terms risk | Work |
|---|---|---|---|---|---|
| Public Invidious/Piped (status quo) | n/a | $0 | Dead today [17] | High | Done, remove |
| yt-dlp on a datacenter VPS/PaaS (Fly, Railway, Render, Hetzner) | yes | $2-6 + egress $0.02/GB [50] | Poor: ranges flagged [26, 43] | High | Medium |
| Same plus residential proxy for extract and stream | yes | about $1/GB used [38]; light use $1-5 | Fair; proxy and yt-dlp churn | High | Medium-high |
| yt-dlp + byte proxy on a home machine or Pi, owner's devices over Tailscale | yes if Tailscale runs on the phone | $0 | Fair-good while the home IP stays unflagged (unmeasured) | High, but private use only | Low-medium |
| Same, public via Cloudflare Tunnel | yes | $0 | Fair; tunnel terms ambiguous [56] | High and public | Medium |
| Cloudflare Containers / Workers | yes | $5+ [51] | Unknown; shared ranges likely flagged | High | Medium-high |
| IFrame `getAvailablePlaybackRates` | yes | $0 | Stable | Low | Tiny, but no ±8% |
| `tabCapture` in the existing extension (pitch shift, EQ only) | no | $0 | Stable API | Medium (processes YouTube audio) | Medium |
| `getDisplayMedia` in the web app | no (desktop Chrome only) | $0 | Prompt every time | Medium | Medium |
| Owner's local audio files | yes | $0 | Stable | None for own files | Medium; not the collection |
| Bandcamp / SoundCloud / Archive | partly | $0 | Weak access or partial catalogues | Varies | High for little coverage |
| Hosted extraction API (vendor) | yes | unknown | Unknown | High | Low |

## Recommendation
Run one experiment: a yt-dlp resolver and byte proxy (the script below) on a residential-IP machine you own, reached only by your own devices through Tailscale, used for the owner's Decks pitch fader and no one else's playback. Reason: it costs nothing, it is the only route where the stream, CORS header and Web Audio all work, and keeping it private bounds the terms exposure to your own use rather than a public service. Keep the iframe as the default engine and ship nothing that makes other listeners depend on it. What would change this: if the home IP is also bot-checked, drop extraction and accept iframe-only volume mixing, adding the desktop-only `tabCapture` pitch-shift/EQ path if wanted; if you decide the terms risk (including to the app's search API key, finding 15) is unacceptable, stop at the iframe.

Cheapest experiment (about an hour, on the home machine; do not run it on a cloud box, that only re-tests finding 5):
```
python3 -m venv ~/ytx && ~/ytx/bin/pip install -U yt-dlp
curl -fsSL https://deno.land/install.sh | sh        # JS runtime for YouTube
for id in dQw4w9WgXcQ 9bZkp7q19f0 kJQP7kiw5Fk; do   # replace with 10 ids from the collection
  ~/ytx/bin/yt-dlp -f 'bestaudio[ext=m4a]' -g --no-playlist "https://www.youtube.com/watch?v=$id" >/dev/null 2>&1 && echo "$id ok" || echo "$id FAIL"; done
```
Pass bar: at least 9 of 10 ok, repeated twice a day over three days. If it passes, save the proxy as `proxy.mjs` (Node 22; tested locally with the 3-line header check below, not with a browser):
```js
import http from 'node:http'; import { execFile } from 'node:child_process'; import { Readable } from 'node:stream';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'range', 'access-control-expose-headers': 'content-range,accept-ranges,content-length' };
const cache = new Map(); // id -> {url, at}; URL is IP-bound and expires in hours
const resolve = (id) => new Promise((ok, no) => {
  const hit = cache.get(id); if (hit && Date.now() - hit.at < 3600e3) return ok(hit.url);
  execFile(process.env.YTDLP || 'yt-dlp', ['-f', 'bestaudio[ext=m4a]', '-g', '--no-playlist', `https://www.youtube.com/watch?v=${id}`], { timeout: 30000 },
    (e, out) => { const url = String(out).trim().split('\n')[0]; if (e || !url) return no(e || new Error('no url')); cache.set(id, { url, at: Date.now() }); ok(url); });
});
http.createServer(async (req, res) => {
  const id = new URL(req.url, 'http://x').searchParams.get('v') || '';
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (!/^[\w-]{11}$/.test(id)) { res.writeHead(400, cors); return res.end('bad id'); }
  try {
    const up = await fetch(await resolve(id), { headers: { range: req.headers.range || 'bytes=0-' } });
    const h = { ...cors }; for (const k of ['content-type', 'content-range', 'accept-ranges', 'content-length']) { const v = up.headers.get(k); if (v) h[k] = v; }
    res.writeHead(up.status, h); Readable.fromWeb(up.body).pipe(res);
  } catch (e) { res.writeHead(502, cors); res.end('no stream: ' + e.message); }
}).listen(8787, '127.0.0.1');
```
```
YTDLP=~/ytx/bin/yt-dlp node proxy.mjs &
curl -sD - -o /dev/null -H 'Origin: https://app.example' -H 'Range: bytes=0-8191' 'http://127.0.0.1:8787/?v=dQw4w9WgXcQ'   # expect 206 + access-control-allow-origin
tailscale serve --bg 8787        # tailnet-only HTTPS URL; never `tailscale funnel` for this test
```
Then in a scratch page on the phone: `<audio crossorigin="anonymous" src="https://<host>.<tailnet>.ts.net/?v=dQw4w9WgXcQ">`, set `playbackRate = 1.08`, `preservesPitch = false`, and pipe it through `createMediaElementSource` to hear that audio is not silent. Kill criteria: more than 1 failure in 10, any `Sign in to confirm` after the first day, or silence through Web Audio on the iPhone.

## Not verified / open questions
- Whether a home or mobile-carrier IP stays unflagged for weeks: measure with the experiment above. My only yt-dlp data is 1 success of 3 from a datacenter-like egress [28, 59].
- Whether a listener on a different IP can play a raw googlevideo URL (reported no [24, 27]); test by opening the URL from a phone on mobile data.
- Whether the Piped hosts are healthy for non-datacenter callers; the egress proxy blocked several probes [16].
- `getAvailablePlaybackRates` exact set on a live player: call it in a page and log it.
- Safari behaviour for `preservesPitch=false` through `createMediaElementSource` on the current stable iOS [58].
- Whether Cloudflare would act on a small private audio tunnel [56], and Internet Archive CORS headers [53].
- Whether the app's existing hidden Decks players already conflict with III.I.9 (players "not displayed" to the user) [35]; that needs a reading of how they are rendered and, if it matters, YouTube's answer.
- No `docs/research/INDEX.md` exists yet, so the README's index line was not added (only this file was permitted).
