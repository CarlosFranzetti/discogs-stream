# Which features do comparable Discogs listening, collection and DJ-prep tools have, and which should this app add?

- Date: 2026-12-04
- Scope: Discogs players and listening tools, Discogs' own collection and wantlist features, collection managers, crate-discovery sites and DJ-prep software. Sources were vendor pages (read in full where a scrape worked), the Spotify developer blog, the GitHub page of an open-source extension, and search excerpts. Reddit and forum items were read only as search excerpts (Reddit pages could not be scraped). Not covered: app store reviews, prices for most tools, 1001Tracklists' data access, Gnoosic's current status. Discollect and DiscoRandom were not found. The terms of Discogs, YouTube, SoundCloud and direct audio are already in `docs/research/INDEX.md` and were not re-researched.
- Check again by: 2027-03-04

## Short answer

Tools that play a Discogs list already exist, and most of this app's browsing features have a match elsewhere. What collectors praise and this app lacks is a "now for sale" signal on wanted records, a "you already own this" flag, and price context on each row. DJs most want BPM and key per track. Discogs does not store either, and the free source most tools used (Spotify) stopped serving them to new apps on 27 November 2024. The practical next step is user-entered BPM and key with sorting and Camelot printing, which needs no audio analysis and no new third-party terms. Features that analyse YouTube, SoundCloud or Bandcamp audio should not be copied until their terms are checked.

## Lookup log

Every lookup in order, including dead ends. Numbers are cited as [n] below.

| # | Looked up (query or URL) | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | search "Disconest Discogs collection player BPM key" | search | Disconest did not appear; returned VinylTagger release pages | reported |
| 2 | search "discogs wantlist player listen before you buy tool" | search | Discogs wantlist page: "Add records and you will be notified when they are for sale in our marketplace"; VinylRank; Discogs Player; diggr.es; r/vinyldjs post | reported (excerpts) |
| 3 | search "discogs to youtube playlist generator collection" | search | Soundiiz ("up to 200 tracks from each playlist" on free); Listogs (Discogs URL to YouTube playlist or CSV); SongShift; Reddit posts | reported |
| 4 | search "Discogs Enhancer browser extension features" | search | Chrome Web Store, vendor site, Firefox add-on, Discogs forum | reported |
| 5 | search "Discollect Dustygroove discogs tool" | search | Dead end: no Discollect tool; Dusty Groove is a record store | dead end |
| 6 | search "DiscoRandom random record picker discogs" | search | Dead end: no DiscoRandom. Found Discogs' own Random Item and Reddit "record roulette" threads | dead end |
| 7 | search "Disconest app vinyl collection" | search | disconest.com homepage; Discoteca (Android collection app) | reported |
| 8 | scrape diggr.es/discogs-player | vendor page | Free for Mac, Windows, Linux. Paste any Discogs label, seller, list or wantlist URL. Track list shows BPM, Cat#, side, year and price. OWNED marks. "Y" adds to Discogs wantlist. "+ CART" fills the Discogs cart. Insights view. Needs a free Discogs token for account features. BPM source not stated | verified (vendor claim) |
| 9 | scrape discogs-player.com | vendor page | Desktop app v1.2.1, macOS (Apple Silicon) and Windows (x64). "Beta testers" sign-up. Filters by genre, style, year, price, condition. Wantlist matching with prices. Export as YouTube links, CSV or seller list. "300 albums a day". Pricing answer not in the extract | verified (vendor claim); price unverified |
| 10 | scrape vinyltagger.com release 883310 | vendor page | Per-track BPM, Camelot code, key, confidence %, source "Measured from iTunes"; "Fix" button; "8/8 analyzed" | verified |
| 11 | scrape vinylrank.com/about | vendor page | Connects Discogs; "Get an email the day a record on your Discogs wantlist is listed for sale"; search collection; spot duplicates; "Get started for free"; "We read your Discogs library to power the app, nothing more" | verified (vendor claim) |
| 12 | scrape disconest.com | vendor page | "Disconest uses Spotify API"; notice: "As of November 2024 Spotify removed access to api endpoints used by Disconest"; "Without these apis Disconests functionality is limited"; bookmarklet on Discogs release pages. No add-to-cart found on the homepage | verified |
| 13 | scrape vinyltagger guide "how BPM and key are detected" | vendor guide | Analyses a snippet: SoundCloud first, then iTunes, then Bandcamp. Essentia (open source, UPF Barcelona) and an in-house Rust engine. Confidence score. Doubled or halved BPM flagged. Shared analyses; hand-typed values kept beside automatic ones. Last updated 13 Oct 2026 | verified (vendor claim) |
| 14 | scrape discogs.com/about/features/collection | Discogs | "simply select the Random Item option or shake your phone". Collection value: "combined lowest, median, and highest values ... based on the most recent sales history" | verified |
| 15 | scrape reddit r/vinyldjs thread | Reddit | Refused by the scraper ("not supported") | dead end |
| 16 | search "Reddit discogs collection BPM key missing DJ wish feature" | search | r/DJs: "Discogs doesn't store [BPM and key], so those mean analysing digital copies"; Discogs forum thread "Does Discogs need a BPM field?": "a lot of DJ-minded Discogs folks seem to want both BPM and key" | reported (excerpts) |
| 17 | search "rekordbox related tracks My Tag feature" | search | r/Rekordbox: to get Related Tracks to work, "EVERY track in the collection has to have at least one tag"; Pioneer forum bug thread on MyTag matching | reported |
| 18 | search "Mixed In Key energy level Camelot key pricing" | search | Vendor pages: Energy Level "from 1-10" for every track; $58 one-time (two secondary sites) | energy verified; price reported |
| 19 | search "Lexicon DJ app features playlist sort key BPM" | search | Lexicon manual: "Ghost Curator ... lists the tracks in your library that mix best with it, ranked ... right key, right BPM, right energy"; playlist sort hotkeys; forum request for BPM and key ordering. Price not found | verified (vendor manual excerpt); price unverified |
| 20 | search "1001tracklists DJ set tracklist search features" | search | Tracklist database with search by track; site meta "best free mixes"; "over 420,000 tracklists" (Apple Music curator page) | reported |
| 21 | search "Radiooooo crate digging music exploration by year and country" | search | Vinyl Factory and Open Culture: pick a country and decade and listen to music of that place and era | reported |
| 22 | scrape radiooooo.com | vendor page | Redirected to the app; navigation shows Shuffle, Explore, Premium. No prices | verified only that a Premium tier is offered |
| 23 | search "Buy Music Club record store subscription listening" | search | "lists of independent music purchasable on Bandcamp" | reported |
| 24 | search "CLZ Music vinyl collection app pricing Discogs import" | search | CLZ imports a Discogs collection (CLZ blog, 2018). Shelfify comparison: CLZ "looks up album details from Discogs". Price not found | reported |
| 25 | search "Spotify Web API changes November 2024 audio features removed" | search | Spotify blog and secondary guides on the removed endpoints | verified via row 26 |
| 26 | scrape developer.spotify.com blog, 27 Nov 2024 | Spotify (primary) | "new Web API use cases will no longer be able to access or use": Related Artists, Recommendations, Audio Features, Audio Analysis, featured and category playlists, 30-second preview URLs. Affects new apps and existing apps "in development mode without a pending extension request" | verified |
| 27 | search "Bandcamp fan collection player listen to purchases feature" | search | bandcamp.com/fans: "Unlimited streaming of your Bandcamp purchases via our iOS and Android app" | reported |
| 28 | scrape github.com/salcido/discogs-enhancer | GitHub | Free, open source (licence not read), Chrome and Firefox. 139 stars. Latest release v3.12.1 (23 Aug 2025). Latest commit 19 Apr 2026. Badges on the README read "Users-10k". Features: block sellers, median price comparison, random item from any page, marketplace filters, currency conversion | verified |
| 29 | search "Gnoosic similar artists music discovery tool" | search | "Gnod is kind of a search engine for music you don't know about"; current status not checked | reported |
| 30 | search "rateyourmusic lists feature user lists albums ranking" | search | Lists and charts; no playback | reported |
| 31 | search "Dustygroove record store listen to samples before buying" | search | Dead end: store listings only; no preview feature found | dead end |
| 32 | search "Hardwax record shop listening booth online previews" | search | Hard Wax home page; a Berlin guide says Hard Wax, HHV and SEVEN "put their whole collection online with track previews" | reported (secondary) |
| 33 | search "MusicBuddy vinyl collection manager features" | search | iOS "Vinyl & CD Tracker" album manager. Price and status not confirmed | reported |
| 34 | search "Vinylfy vinyl collection app" | search | Dead end: Vinylfy not found. Found Vinyl Portfolio (condition, paid price, value; "Free"; syncs), My Vinyl+ and Plastic (manages Discogs; public page) | dead end for name; others reported |
| 35 | search "discogs release recommendations based on your collection feature" | search | Discogs support article and forum threads on the "Recommendations" panel. Algorithm not described | reported; mechanism unverified |
| 36 | search "Vinyl Hub app record collection listen discogs" | search | Discogs Vinyl Hub (2014): a user-built directory of record stores. Discogs app (2025): collection management | reported |

## Findings

1. **Discogs already has some of the collector features.** Its collection gives a random pick (Random Item, or shake the phone) and a lowest, median and highest value from sales history [14]. Its wantlist promises a notification "when they are for sale in our marketplace" [2]. So a "now for sale" alert is not new, and this app's version has to add listening to it.
2. **Diggr is the closest match for a player.** It plays any Discogs label, seller, list or wantlist, shows BPM in the track list, marks records you already own, and adds to the wantlist or cart from the same screen [8]. Its BPM source is not stated, so it cannot be copied as a data plan.
3. **Discogs Player is a seller-inventory digger.** It promises 300 albums a day, wantlist matching with prices, and export as YouTube links or CSV [9]. Its one testimonial is from a DJ and is vendor-supplied. Pricing and release status are not verified.
4. **VinylRank is the alert tool.** It emails when a wanted record is listed, searches the collection, and flags duplicates. Its site says "Get started for free" [11].
5. **Discogs Enhancer is the only long-lived open-source option.** It is free, has 139 stars, and has had no release since 23 Aug 2025, though commits continued to 19 Apr 2026 [28]. Its features are marketplace helpers (seller block, median price comparison, currency), not listening.
6. **BPM and key have a source problem.** VinylTagger analyses short audio snippets from SoundCloud, then iTunes, then Bandcamp [13]. Disconest relied on Spotify audio features, which Spotify removed for new apps, and for development-mode apps without a pending extension request, on 27 Nov 2024 [26]. Disconest's own notice says its functions are now limited [12].
7. **DJ software sets the bar for "what to play next".** Lexicon ranks tracks that mix with the current one by key, BPM and energy [19]. Mixed In Key rates energy from 1 to 10 for every track [18]. rekordbox's Related Tracks depends on every track having a tag [17], which is a setup burden to avoid.
8. **Demand evidence is thin.** Most user sentiment here is a search excerpt or a vendor testimonial. The strongest independent signals are the r/DJs and Discogs forum requests for BPM and key [16].

### Tool landscape

| Tool | What it does | Praised or asked for (source) | Pricing | Maintained? |
|---|---|---|---|---|
| Diggr [8] | Plays any Discogs label, seller, list or wantlist; BPM, OWNED, Y and + CART | "Never buy a record twice"; BPM in the list (vendor) | Free (vendor); Mac, Windows, Linux | Site current; release date not checked |
| Discogs Player [9] | Seller and wantlist digger; export to YouTube or CSV | Testimonials (vendor-supplied) | Not verified; beta sign-up | v1.2.1 listed; date not verified |
| VinylRank [11] | Wantlist alerts, collection search, duplicates | "never buy twice" (vendor) | Free (vendor) | Site current |
| VinylTagger [10, 13] | BPM, key and Camelot per track from snippets; print labels | Community votes; manual corrections (vendor) | Not verified | Guide updated 13 Oct 2026 |
| Disconest [12] | BPM and key from Spotify data; bookmarklet | Reddit post "I made a tool for vinyl djs to find tempo and keys" (search excerpt, row 16 query) | Not verified | Limited since Spotify change |
| Discogs Enhancer [28] | Marketplace helpers in Chrome and Firefox | Chrome badges about 10k users | Free, open source | Last release Aug 2025; last commit Apr 2026 |
| Discogs Collection [14] | Catalogue, random pick, value | Discogs' own feature | Free account | Yes |
| Lexicon DJ [19] | Playlist sort; Ghost Curator | Forum requests for key and BPM ordering | Not verified | Manual present |
| Mixed In Key [18] | Key, BPM, energy 1-10, cue points | Vendor pages | $58 one-time (reported) | Vendor pages current |
| rekordbox MyTag [17] | Tags and Related Tracks | Reddit: works only if every track is tagged | Not verified | Not checked |
| Radiooooo [21, 22] | Pick a country and decade and listen | Coverage in press (reported) | Premium tier exists | Live |
| 1001Tracklists [20] | Tracklist database: which DJs played which tracks | "Over 420,000 tracklists" (reported) | Free mixes (vendor) | Live |
| Bandcamp fans [27] | Stream your purchases in the app | Reported excerpt | Free | Live |
| Listogs, Soundiiz, SongShift [3] | Discogs list to YouTube playlist | Reddit launch post (reported) | Soundiiz free: 200 tracks per playlist (reported) | Not verified |
| CLZ Music [24] | Collection manager with Discogs import | Reported | Not verified | Not verified |
| MusicBuddy [33] | Album manager on iOS | Reported | Not verified | Not verified |
| Vinyl Portfolio [34] | Condition, paid price, value | Vendor page: "Free" | Free (vendor) | Not verified |
| Gnoosic [29] | Similar-artist discovery | Reported | Free | Not verified |

## Options

Effort is a guess for this codebase: small (a day or two, existing data), medium (a week or so, one new table or one external call), large (new pipeline or new third-party terms). "This app" is checked against `PRD.md` and `FUTURE.md` (B-items, A6, non-goals in PRD section 5).

| Feature | Tools (row) | This app | Effort | Data it needs |
|---|---|---|---|---|
| Per-track BPM and key (Camelot), shown in queue | Diggr [8], VinylTagger [10], Lexicon [19], Mixed In Key [18] | No (B12; PRD open question 3) | Medium if typed by hand; large if analysed | BPM and key per track; Discogs does not hold them [16] |
| Sort and filter by BPM, key, energy | Lexicon [19], Diggr [8] | No | Small once BPM and key exist | Same columns |
| "Mixes well with this record" ranking | Lexicon [19] | No | Medium | BPM, key, energy |
| Energy level 1 to 10 per track | Mixed In Key [18] | No | Small if typed; large if analysed | User value or analysis |
| Camelot and BPM printed for sleeves | VinylTagger [13], Mixed In Key [18] | No | Small | BPM and key |
| "Now for sale" alert on wanted records | VinylRank [11], Discogs wantlist [2] | No | Medium | Marketplace listings per wanted release; Discogs rate limit 60 per minute (PRD section 8); terms check first |
| Median and lowest price on every row; collection value | Discogs [14], Discogs Enhancer [28], VinylRank [11], Diggr [8] | Partly: lowest price on wantlist rows (B1); B13 planned | Medium | Marketplace stats via `discogs-public` (already cached 24 h) |
| "Already own it" flag | Diggr [8], VinylRank [11] | No | Small | Collection release IDs; other pressings need a master lookup (not verified) |
| Random pick inside the current filter | Discogs [14], Radiooooo [21] | Partly: shuffle exists, not within a filter | Small | None new |
| Explore by decade and country | Radiooooo [21] | Partly: decade and country facets exist; no exploration view | Medium | Year and country (exist) |
| Collection insights (year, style, label, value) | Diggr [8] | Partly: facet counts only | Medium | Existing fields; value needs marketplace stats |
| Export playlist as YouTube links or CSV | Discogs Player [9], Diggr [8], Listogs [3] | No (B11 planned) | Small | Track and YouTube IDs (exist) |
| Write a playlist to YouTube Music | Soundiiz [3], SongShift [3] | No | Medium | YouTube account authorisation; quota (PRD section 8); terms not checked |
| Add a wanted record to the Discogs wantlist from the player | Diggr [8], Discogs Player [9] | No (B13 planned) | Small to medium | Discogs write call (endpoint not verified) |
| Send seller stock to the Discogs cart | Diggr [8], Discogs Player [9] | No; against the spirit of the PRD non-goals | Medium | Not verified; see "Do not copy" |
| Browse a seller's or label's stock and listen | Discogs Player [9], Diggr [8] | No | Large | Paced marketplace data; terms not checked |
| Similar records from the playing record | Gnoosic [29], Discogs recommendations [35] | Partly: extension only (B4 planned) | Medium | Similarity source not verified |
| "What did DJs play this record in?" | 1001Tracklists [20] | No | Large | Data access and terms not verified |
| Condition, sleeve and purchase-price notes | Vinyl Portfolio [34], Discogs collection [14] | No | Medium | Discogs notes and condition fields (not verified) |
| Friends' and shared shelves | Diggr [8] | No (PRD non-goal: no social features) | n/a | n/a |
| Preview or cue a record before buying | Diggr [8], Hard Wax [32], Bandcamp [27] | Partly: full play via YouTube; cue preview blocked (B3, A6) | Large | Direct stream source (A6) |
| Custom tags on records (like MyTag) | rekordbox [17] | Partly: playlists act as overlapping tags | Small to medium | None new |

## Recommendation

### Ten most valuable missing features

**For a collector who wants to hear what they own and decide what to buy**

1. **"Now for sale" alerts on wantlist items, playable before buying.** VinylRank sells the email alert [11] and Discogs notifies natively [2], so the value here is listening to a new listing in the same list. Medium.
2. **Median and lowest price on each row, and a collection value.** Discogs shows lowest, median and highest for a collection [14], and Discogs Enhancer compares listed prices with the median [28]. Small to medium; B1 and B13 already point this way.
3. **"Already own it" flag on wantlist rows and in search.** Diggr's OWNED marks and VinylRank's duplicate check exist so people stop buying twice [8, 11]. Small.
4. **Random pick inside the current filter.** Discogs' Random Item and shake [14] and Radiooooo's country-and-decade shuffle [21] show collectors like a random pick with a boundary. Small.
5. **Explore by decade and country.** Radiooooo's model [21] goes beyond the facet counts this app already has. Medium.
6. **Add to wantlist from the player.** Diggr's "Y" [8] captures a record at the moment it is heard. Small to medium; B13.
7. **Collection insights by year, style, label and value.** Diggr's Insights view [8]. Medium.
8. **Export a playlist as YouTube links or CSV.** Discogs Player [9], Diggr [8] and Listogs [3] all do it; B11 already plans it. Small.
9. **Similar records from the playing record.** Gnoosic [29] and Discogs' recommendations [35] show demand; B4 covers the extension only. Medium; the similarity source is unverified.
10. **Seller and label stock listening.** Discogs Player and Diggr are built on it [8, 9]. Large and terms-sensitive; last.

**For a DJ preparing a set from their own records**

1. **BPM per track, typed by hand first.** Diggr shows it [8], VinylTagger publishes it [10], and DJs say Discogs lacks it [16]. Medium when typed; large when analysed.
2. **Camelot key, shown and filterable.** Lexicon [19] and VinylTagger [10] treat key as a column. Small once item 1 exists. Key moves with pitch: VinylTagger notes a +6% pitch shifts the key by about a semitone [10].
3. **Sort a playlist by key, then BPM, and export the running order.** Lexicon's playlist sort [19] and a DJ-forum request for exportable set plans (search excerpt, row 16). Small.
4. **"Mixes well with this" ranking by key, BPM and energy.** Lexicon's Ghost Curator [19]. Medium; needs item 1 and item 5.
5. **Energy level 1 to 10 per record, for set shape.** Mixed In Key [18]. Small if the user types it; large if derived from audio.
6. **Camelot and BPM printed for sleeve stickers.** VinylTagger's label guide [13] and Mixed In Key's cover-art tip [18]. Small once items 1 and 2 exist.
7. **Tracklist lookup: which DJs played this record.** 1001Tracklists [20] is the main database. Large; data access unverified.
8. **Set plan export with runtime, BPM and key.** Combines items 1 to 3 with the existing runtime totals (PRD section 4.3). Small after items 1 to 3.
9. **Pitch-aware key readout on the decks.** Needed once pitch works on a deck; pitch is blocked by A6. Small after A6.
10. **Crate gap finder: which keys and tempos the crate lacks.** My inference from items 1 and 2, not seen in any tool here; demand unverified. Medium.

### Do not copy

1. **Audio analysis or caching of YouTube audio for BPM or key.** `docs/research/INDEX.md` (direct-audio row) says every extraction route breaches YouTube's terms.
2. **Analysing SoundCloud, iTunes or Bandcamp snippets the way VinylTagger does [13].** SoundCloud's API terms forbid persistently storing titles and images and name a combined SoundCloud-with-YouTube experience (INDEX, SoundCloud row). Whether analysis is allowed was not checked. Research before building.
3. **Spotify audio features as a BPM source.** Removed for new apps on 27 Nov 2024 [26]. Disconest is already limited by it [12]. Do not build on it.
4. **Automated mass digging.** Discogs Player's "300 albums a day" [9] runs against the rate limit the PRD sets (60 requests a minute, section 8). The `discogs-public` queue paces requests for this reason. Do not add a faster crawl.
5. **Cart and buy from inside the app.** Diggr's "+ CART" [8] and Discogs Player's export to a seller's cart [9] go past the PRD non-goal of no listing or selling actions (section 5). Link out to Discogs instead.
6. **Storing marketplace listings or Discogs images for alerts.** VinylRank stores the library [11]. Discogs images are restricted data (INDEX, image row). Check Discogs API terms before storing listings beyond a session.
7. **Social shelves and friends' crates.** Diggr's friends' crates [8] conflict with the PRD non-goal of no social features.
8. **Downloading purchased audio.** Fan-account download tips for Bandcamp (search excerpt, row 27) conflict with the non-goal of no ripping or downloading.
9. **Bulk writes to YouTube playlists.** Transfer tools [3] write at scale. YouTube quota is 10,000 units a day, and a search costs 100 (PRD section 8). Quota cost of playlist writes was not checked.

### Recommendation

Build the cheap collector items first, all on data the app already has or already fetches: the "already own it" flag, a median price beside the lowest, and a random pick inside the current filter. Then take the next step on BPM and key: add a user-entered BPM and key (and an energy level from 1 to 10) per track in the queue and the playlist editor, with sorting by key then BPM and a printable Camelot label. That needs no audio analysis and no new third-party terms, and it fits the per-track cache that B12 already describes. Hold the "now for sale" alerts until the Discogs terms on polling marketplace data and storing listings are checked. What would change this: a licensed BPM or key dataset becoming available, or a checked terms result that allows snippet analysis. In that case, analysed values would sit beside typed ones, as VinylTagger does [13].

## Not verified / open questions

- Prices and business models for Discogs Player, Diggr, VinylRank, VinylTagger, Mixed In Key, Lexicon, CLZ and MusicBuddy. Only vendor claims or secondary sites were read.
- Disconest's add-to-cart feature and pricing: not on the homepage [12]; not found elsewhere.
- Gnoosic's current status [29]; Hard Wax's previews, which come from one secondary guide [32]; Radiooooo's Premium price [22].
- Discogs recommendations: the mechanism is not described in any source read [35].
- Discogs API endpoints for adding to the wantlist, reading seller inventory, and reading notes and condition: not checked.
- Terms of 1001Tracklists data access, Essentia's licence, and snippet-source terms for analysis (iTunes, Bandcamp, SoundCloud) for BPM analysis.
- Quota cost of YouTube playlist writes (not checked).
- Discollect, DiscoRandom and Vinylfy: not found under those names (rows 5, 6, 34). Dusty Groove has no preview feature found (row 31).
- Demand signals are mostly search excerpts or vendor testimonials. No store reviews were read, and no Reddit thread was read in full.
- New research to run next (not done here, index row to be added by whoever dispatches): (1) Discogs API terms on polling marketplace listings and storing them; (2) terms of snippet sources for BPM analysis; (3) YouTube quota cost of playlist writes.
