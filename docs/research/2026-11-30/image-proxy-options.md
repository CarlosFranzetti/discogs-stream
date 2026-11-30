# Should cover art keep being hot-linked, or go through a resizing/caching layer, and which layer?

- Date: 2026-11-30
- Scope: Vendor pricing and docs for Vercel Image Optimization, Supabase Storage and Edge Functions, Cloudflare Images and Workers, Cloudinary, ImageKit, wsrv.nl, imgproxy, and a Hetzner VM price (for self-hosting), plus the Discogs API terms and image docs. Not looked at: the app's code, live traffic, measured cover-art byte sizes (any size below is an estimate and is labelled as one), other CDNs, and legal advice. `docs/research/INDEX.md` is named in the README but was not in the folder listing, so no earlier answer was reused.
- Check again by: 2027-02-28

## Short answer

Keep hot-linking as the base, but stop sending full 600 px covers to 40 px list rows: Discogs already returns a 150 px variant (`uri150`), which needs no new service. Add a layer only if measured bytes or format conversion are a real problem. If one is needed, Vercel Image Optimization fits a Vercel-hosted Vite app best: Hobby includes 5,000 transformations a month, and past that the app gets errors (not charges), so it must fall back to the original URL. Mirroring covers into Supabase Storage is the last choice: it copies someone else's images, and Discogs terms limit storing and caching that content. Every option that keeps copies carries that concern.

## Lookup log

| # | Looked up (search query, URL, file path or command) | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | `docs/research/README.md` (Read) | local file | Format and rules for this ledger | verified |
| 2 | `ls docs/research/` (Bash) | local folder | No `INDEX.md` present; `2026-11-30/` folder exists | verified |
| 3 | vercel.com/docs/image-optimization/limits-and-pricing (WebFetch, last_updated 2026-11-12) | Vercel docs | Hobby: 5K transformations, 300K cache reads, 100K cache writes per month. Over limit: new images 402, cached images keep working, no charge. Pro: $0.05-0.0812 per 1K transformations, $0.40-0.64 per 1M reads, $4.00-6.40 per 1M writes. Billed on MISS and STALE. Sources jpeg/png/webp/avif, max 8192 px, output max 10 MB | verified |
| 4 | vercel.com/docs/image-optimization (WebFetch, last_updated 2026-08-13) | Vercel docs | Cache key: url, w, q, Accept header. Remote TTL = larger of upstream max-age and `minimumCacheTTL` (default 3600 s). `/_vercel/image?url=&w=&q=` for non-Next frameworks. Each request counts toward Fast Data Transfer and CDN requests | verified |
| 5 | supabase.com/docs/guides/storage/image-transformations (WebFetch) | Supabase docs | "Image Resizing is currently enabled for Pro Plan and above." $5 per 1,000 origin images (Pro and Team). Width/height 1-3000, file max 50 MB | verified (summary by fetch tool) |
| 6 | supabase.com/pricing (WebFetch) | Supabase pricing page | Free: 1 GB storage, 5 GB egress, 5 GB cached egress, paused after 1 week of inactivity. Pro: from $25/mo, 100 GB storage then $0.0213/GB, 250 GB egress then $0.09/GB | verified (summary by fetch tool) |
| 7 | vercel.com/docs/build-output-api/configuration (WebFetch, last_updated 2026-07-27) | Vercel docs | `images` schema: `sizes` and `domains` required; `remotePatterns`, `localPatterns`, `minimumCacheTTL`, `formats`, `qualities` optional. `/_vercel/image` exists when `images` is defined | verified |
| 8 | "wsrv.nl image proxy fair use limits free image resizing service" (WebSearch) | search | Points to wsrv.nl FAQ; no formal fair-use policy found | reported |
| 9 | developers.cloudflare.com/images/pricing/ (WebFetch) | Cloudflare docs | Free: up to 5,000 unique transformations/month; beyond gives error 9422, not billed; no stored images on Free. Paid: first 5,000 included, then $0.50 per 1,000 unique transformations | verified |
| 10 | cloudinary.com/pricing (WebFetch) | Cloudinary pricing | Free: 25 credits/month; 1 credit = 1,000 transformations, or 1 GB storage, or 1 GB bandwidth. "Remote fetch" listed as included. Plus $99/mo (225 credits). Overage not described | verified |
| 11 | vercel.com/docs/project-configuration/vercel-json (WebFetch, first try) | Vercel docs | Output too large (95.6 KB); preview showed no images section | dead end |
| 12 | wsrv.nl/faq (WebFetch) | wsrv.nl FAQ | Free "as-is", best-effort support, use in products "permitted". 2,500 uncached images per 10 min per visitor IP, then IP blocked for 1 hour. Cache at least 7 days, at most 31. Origin-domain filter; some sites refused. BSD 3-Clause (code). No hotlinking or copyright statement | verified |
| 13 | developers.cloudflare.com/images/transform-images/transform-via-workers/ (WebFetch) | Cloudflare docs (dateModified 2026-11-25) | `cf.image` available on any zone hosting a Worker, including workers.dev. Billed to the Worker's account. Plan and rates not stated | verified (partial) |
| 14 | imagekit.io/pricing (WebFetch) | ImageKit | HTTP 404 | dead end |
| 15 | Grep for images section in the saved vercel.json copy (Grep) | local file | No matches (multiline pattern) | dead end |
| 16 | "ImageKit pricing free plan bandwidth media storage overage" (WebSearch) | search | Third-party sites disagree (20 GB vs 25 GB free bandwidth; 3 GB vs 5 GB storage); says transformations unmetered on free | reported |
| 17 | vercel.com/docs/project-configuration/vercel-json (WebFetch, narrowed prompt) | Vercel docs | Saved output of 95.6 KB; read in row 19 | verified (via row 19) |
| 18 | imagekit.io/plans (WebFetch) | ImageKit | Free $0: 20 GB bandwidth (monthly limit), 3 GB DAM storage (fixed), transformations "with monthly limits"; no Free overage stated. Lite $9/mo: 40 GB, $0.5/GB over. Pro $89/mo: 225 GB, $0.45/GB over | verified |
| 19 | Bash sed on the saved copy of row 17 (lines 489-530) | local file of fetched page | `images` key in vercel.json: sizes (required), localPatterns, remotePatterns, minimumCacheTTL, qualities, formats (`image/avif`, `image/webp`), dangerouslyAllowSVG, contentSecurityPolicy, contentDispositionType | verified |
| 20 | vercel.com/docs/limits/fair-use-guidelines (WebFetch, last_updated 2026-11-12) | Vercel docs | Hobby included: first 100 GB Fast Data Transfer; image 5K / 300K / 100K. Pro rates $0.05 per 1K, $0.40 per 1M reads, $4.00 per 1M writes | verified |
| 21 | "Discogs API terms of use images cover art hotlinking caching restrictions" (WebSearch) | search | Found the TOU page but no image-rule text; TOU last updated 2025-05-27 | reported |
| 22 | imgproxy.net/pricing (WebFetch) | imgproxy | Pro: $49/mo or $499/yr. Open-source licence not stated on this page | verified |
| 23 | support.discogs.com/hc/en-us/articles/360009334593 (WebFetch) | Discogs TOU | HTTP 403 | dead end |
| 24 | developers.cloudflare.com/images/transform-images/transform-via-url/ (WebFetch) | Cloudflare docs (dateModified 2026-11-25) | Same-zone sources by default; external sources need an allowlist. Plans, width range and price not stated | verified (partial) |
| 25 | github.com/imgproxy/imgproxy (WebFetch) | imgproxy repo | "imgproxy is licensed under the Apache License 2.0." Basic formats include WebP and AVIF | verified |
| 26 | support.discogs.com TOU article (Firecrawl scrape, same URL as row 23) | Discogs TOU, "Last Updated: May 27th, 2025" | Images are "Restricted Data". Restricted Data: no transfer to third parties, no commercial use. "You may not cache or store the Content longer than is necessary to provide a service to Your application's users." No display of content more than 6 hours older than the source. Show "Data provided by Discogs" with a link. Commercial use "generally permitted" subject to discretion | verified |
| 27 | "Cloudflare Image Resizing pricing free plan zone requirement transformations 2026" (WebSearch) | search | Consistent with rows 9 and 24; older 2023 post said Pro-only for the legacy product | reported |
| 28 | www.discogs.com/developers (WebFetch) | Discogs API docs | HTTP 403 | dead end |
| 29 | supabase.com/docs/guides/functions/limits (WebFetch) | Supabase docs | Maximum memory 256 MB; Free wall-clock 150 s; request idle timeout 150 s. No invocation cap found on page | verified |
| 30 | hetzner.com/cloud (WebFetch) | Hetzner | "Regular Performance" from € 5.49/month excl. VAT. Included traffic not stated on page | verified (partial) |
| 31 | www.discogs.com/developers (Firecrawl scrape; output too large, saved to file) | Discogs API docs | Image object has `uri` (fit-in 600x600) and `uri150` (fit-in 150x150). "Image requests require authentication and are subject to rate limiting." Returned image URLs are signed | verified |
| 32 | "Hetzner Cloud server price per month traffic included 20 TB EUR" (WebSearch) | search | Official pages disagree on included traffic and overage; one mirror shows lower traffic on some plans | reported / conflicting |
| 33 | Grep-style extraction (`grep -o`) of the saved copy of row 31 (Bash) | local file | Confirms `uri150`, Discogs image auth wording, signed-URL note, rate-limit tier table (no credentials = low tier, no image URLs) | verified |

## Findings

1. Vercel Hobby allowance: 5,000 transformations, 300,000 cache reads and 100,000 cache writes per month [3]. Transformations are billed only on cache MISS and STALE [3][4]. Past the Hobby limit, new images fail with 402, cached images keep working, and Vercel says it will not charge for exceeding limits [3].
2. Vercel Pro overage: $0.05 per 1K transformations, $0.40 per 1M reads, $4.00 per 1M writes [3][20]. Hobby includes the first 100 GB of Fast Data Transfer [20]; image responses count toward it [4].
3. Remote-image cache lifetime is the larger of the upstream `Cache-Control` max-age and `minimumCacheTTL` (default 3600 s) [4]. The upstream header can therefore set the lifetime above the value the app chooses [4].
4. Vercel config: a `vercel.json` `images` block with a required `sizes` list (a requested `w` must be in it), `remotePatterns` for the allowed source host, `formats` (`image/avif`, `image/webp`) and `qualities` [7][19]. Non-Next.js apps use `/_vercel/image?url=…&w=…&q=…` [4]. The docs say the endpoint exists whenever `images` is defined [7]. Whether a plain Vite static build gets it has not been tested here.
5. Transformation count, derived from [3]: with one width per cover, 500 to 4,000 covers need 500 to 4,000 transformations, under the 5,000 Hobby cap. With two widths, 1,000 to 8,000 are needed, so a full 4,000-cover library would exceed the cap in its first month. Later views hit the cache.
6. Supabase: Storage image transformations need Pro or higher, at $5 per 1,000 origin images [5]. Free storage is 1 GB and egress 5 GB, and a Free project is paused after one week of inactivity [6]. Pro starts at $25/month [6]. Edge Functions on Free have 256 MB memory and a 150 s wall-clock limit [29].
7. Storage estimate (assumption, not measured): at 60 to 120 KB per 600 px cover, 4,000 covers take about 240 to 480 MB, which fits 1 GB. Thumbnails at 150 px are much smaller; the sample size needed to confirm this is in the open questions.
8. wsrv.nl: free, offered "as-is", with best-effort support [12]. Limit: 2,500 uncached images per 10 minutes per visitor IP, then a 1-hour block [12]. Caching at least 7 days, at most 31 [12]. It does not discuss hotlinking or image copyright [12]. Uptime is described only as best-effort [12].
9. Cloudflare Images Free: 5,000 unique transformations a month, then error 9422 with no charge; no stored images on Free [9]. Beyond that, $0.50 per 1,000 on paid plans [9]. URL transforms of external sources need an allowlist on the zone [24]. A Worker can call `cf.image` on any zone it runs on, including workers.dev [13]. Plan and rate details for the Worker path were not stated [13].
10. Cloudinary Free: 25 credits a month, where one credit is 1,000 transformations, 1 GB storage or 1 GB bandwidth [10]. Remote fetch is listed as included [10]. Overage on Free is not described [10].
11. ImageKit Free: 20 GB bandwidth and 3 GB storage a month, with transformations under monthly limits [18]. Overage on Free is not stated; Lite is $9/month with $0.50/GB overage [18].
12. imgproxy: open source under Apache 2.0 [25]; Pro is $49/month or $499/year [22]. The cheapest Hetzner shared plan is from €5.49/month excluding VAT [30]. Its included traffic is not confirmed and search results conflict [32].
13. Discogs images are "Restricted Data" [26]. Restricted Data may not be transferred to third parties or used commercially [26]. Content may not be cached or stored "longer than is necessary to provide a service" [26]. Attribution must read "Data provided by Discogs" with a link beside the data [26].
14. Discogs image objects give `uri` (600 px fit-in) and `uri150` (150 px fit-in) [31]. Image requests need authentication and are rate-limited; the returned URLs are signed, and the docs say requesting them should succeed [31][33].
15. Sizing, derived: 40 CSS px at 2x is 80 px and at 3x is 120 px, so `uri150` covers list rows. 300 CSS px at 2x is 600 px, which `uri` covers. Neither needs a resizer for correctness.

## Options

| Option | Free allowance | Cost beyond | Work to adopt | Main risk |
|---|---|---|---|---|
| 0. Keep hot-linking the full `uri` for everything (status quo) | None needed; no service | $0 | None | Sends 600 px per 40 px row; depends on signed URLs staying valid |
| A. Hot-link `uri150` for list rows and `uri` for the main cover, with browser cache | No service; no copies on our side [31] | $0 | Small: pick the field in the data mapping; set cache headers if the host allows (not checked) | No format conversion; still inside Discogs TOU caching limits [26] |
| B. Vercel Image Optimization (`/_vercel/image`, `vercel.json` `images`) | Hobby: 5K transforms, 300K reads, 100K writes a month; 100 GB Fast Data Transfer [3][20] | Hobby: 402 errors, no charge [3]. Pro: $0.05/1K transforms, $0.40/1M reads, $4/1M writes [3] | Medium: config, URL rewrite, fallback to original on error; test on a static deploy first | Copies cached on Vercel's CDN; 402 on quota; TTL partly set by upstream [4] |
| C. Mirror covers into a Supabase Storage bucket via an Edge Function | 1 GB storage, 5 GB egress, 5 GB cached egress; Free pauses after 1 week idle [6] | Pro from $25/mo; $0.0213/GB storage; $0.09/GB egress [6]. Transforms Pro only, $5/1K origins [5] | High: function, bucket, DB fields, refresh and cleanup | Re-hosting Discogs images [26]; pause risk; quota |
| D. wsrv.nl (`wsrv.nl/?url=…&w=…`) | Free, as-is; 2,500 uncached images per 10 min per IP [12] | None (free); no SLA | Small: URL rewrite | Third party sees every request; best-effort; caches copies 7-31 days [12] |
| E. Cloudflare: Images transforms by URL, or a Worker with `cf.image` | 5,000 unique transforms a month; error, not charge, beyond [9] | $0.50 per 1,000 on paid plans [9] | Medium: needs a zone or Worker; allowlist for external sources [24] | Caches copies; Worker maintenance; plan/rate for Worker path unverified [13] |
| F. Cloudinary fetch delivery | 25 credits a month; 1 credit = 1,000 transforms or 1 GB [10] | Overage not described; Plus $99/mo [10] | Small to medium: account and URL form (URL form not read this session) | New vendor; copies cached; terms as in row 26 |
| G. ImageKit URL endpoint | Free: 20 GB bandwidth, 3 GB storage a month [18] | Lite $9/mo, $0.50/GB over; Pro $89/mo, $0.45/GB over [18] | Small to medium | Free overage unclear; third-party-URL support not checked |
| H. imgproxy self-hosted on a small VM | Open source, Apache 2.0 [25] | Hetzner from €5.49/mo excl. VAT; Pro $49/mo [22][30] | High: run container, TLS, domain, allow-list, monitoring | Operations burden; abuse controls; copies cached in your own CDN |

Re-host or proxy, for the terms question (general concern, not legal advice):
- Re-hosting (copies kept by us): C. Most exposed to the Discogs storage and transfer rules [26].
- Proxy that caches copies on a third-party or CDN (B, D, E, F, G, H): the same caching clause applies to the copies, and sending Discogs-derived content through a third party raises the transfer clause [26].
- Hot-link (0, A): no copy kept by the app. Browser caching still stores a copy on the viewer's device, which the TOU clause covers too [26], but this is the lowest exposure.

## Recommendation

Ranked for a hobby app with a handful of users on Vercel Hobby and Supabase Free:

1. Option A now. Use `uri150` for list rows, keep hot-linking, and do not add a server. This removes most of the waste at no cost and adds no copies.
2. Option B only if measured bytes or format conversion matter after A. It fits 500-4,000 covers at one width under the 5,000 Hobby cap. Build the fallback to the original URL first, because the 402 response appears when quota runs out.
3. Option E (Cloudflare) if the app moves off Vercel or needs more transforms; 5,000 free a month is the same order as B.
4. Option H (imgproxy) only if full control is worth running a server.
5. Option D (wsrv.nl) only as a throwaway experiment: best-effort, rate-limited, third party sees traffic.
6. Options F and G add a vendor and terms surface without a clear gain at this scale.
7. Option C last: it copies covers, uses the small Free quotas, and risks a pause.

What would change this: measured thumbnail bytes that make A too heavy; a Discogs answer that permits or forbids caching; a move off Vercel; or a library well above 4,000 covers.

## Not verified / open questions

- Whether a plain Vite static deployment with only a `vercel.json` `images` block serves `/_vercel/image`. Test with a throwaway deploy and one URL.
- Lifetime of Discogs signed image URLs (row 31 says they are signed, not how long they last). Needed for any proxy or mirror that stores the URL.
- Whether Discogs permits caching images at all, and for how long (row 26 limits caching of "Content" generally; it does not name images). Ask Discogs through its Help Center.
- Cloudflare Worker `cf.image` rules for arbitrary remote origins, and its price (row 13 gave no rates).
- Cloudinary overage behaviour on Free, and the exact fetch URL form (not read on a vendor page this session).
- ImageKit Free overage behaviour and whether third-party URLs work on Free (row 18 did not say).
- Hetzner included traffic on the €5.49 plan (row 30 did not state it; row 32 conflicts).
- Real cover-art sizes: sample 50 covers at `uri150` and `uri` and record bytes; the storage and transform estimates above depend on it.
- Browser and service-worker caching behaviour was not checked against MDN or the browser docs in this session.
- Supabase Smart CDN pricing and behaviour were not checked.
- Vercel Pro overage figures use the regional ranges on row 3; the fair-use page (row 20) gives single figures.
