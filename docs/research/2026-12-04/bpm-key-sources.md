# Where can a metadata-only app get tempo (BPM) and musical key for a track?

- Date: 2026-12-04
- Scope: Spotify, Deezer, MusicBrainz, AcousticBrainz, ListenBrainz, GetSongBPM, Tunebat, Beatport, Traxsource, Juno Download, Bandcamp, Discogs, Million Song Dataset and Kaggle-style Spotify dumps, and tap tempo. Measured with curl: Deezer (search, track by id, track by ISRC), AcousticBrainz, MusicBrainz, ListenBrainz, GetSongBPM and Tunebat front pages. Not checked: Rekordbox, Serato and Traktor manuals; Beatport and Traxsource full terms; GetSongBPM's own API page (403 to both WebFetch and curl); Discogs developer docs (403); Deezer's API reference (not rendered). Sample size for Deezer is 24 queries, not a coverage study.
- Check again by: 2027-03-31 (API access and terms change often; the Deezer and GetSongBPM terms questions should be settled by a direct answer from each vendor, not by a re-check)

## Short answer
Nothing free, legal and reliable covers obscure electronic vinyl at scale. Deezer's track object has a `bpm` field that is filled for many tracks and is 0 for others; a live probe returned real values for 6 of 8 electronic hits and 0 for 2. GetSongBPM is the only documented, key-issued API that returns tempo and musical key by artist and title, but its terms require a backlink and I could not confirm caching rights. Spotify's audio features are closed to new apps, AcousticBrainz is frozen at 2022, and the DJ shops either closed or have no open API. Recommendation: look up Deezer by ISRC or artist+title first and GetSongBPM second, store results per track with their source, and fall back to tap tempo plus manual key entry stored per user.

## Lookup log
| # | Looked up | Source | What it said | Confidence |
|---|---|---|---|---|
| 1 | WebSearch: Spotify audio features endpoint deprecated new apps Nov 2024 | search results | Community posts say Audio Features is closed to new apps | reported |
| 2 | WebFetch developer.spotify.com/blog/2024-11-27-changes-to-the-web-api | Spotify blog | "new Web API use cases will no longer be able to access or use the following endpoints and functionality"; list includes Audio Features and Audio Analysis; "Applications with existing extended mode Web API access ... remain unaffected" | verified |
| 3 | WebFetch Spotify getting-started and changelog | Spotify docs | Audio features pages exist as navigation links only; changelog has no Nov 2024 entry | verified (absence on that page) |
| 4 | curl https://api.deezer.com/search?q=track:"Strings Of Life" artist:"Derrick May" | Deezer API | 200; track object with id 2205360757, isrc GBJX31936012, duration 454 | verified (measured) |
| 5 | curl https://api.deezer.com/track/2205360757 | Deezer API | `"bpm": 0`, `"gain": -9.4` | verified (measured) |
| 6 | Python loop: 24 Deezer searches for electronic tracks, then /track/{id} | Deezer API | 8 hits with bpm: Strings Of Life 0; Good Life (Inner City) 121.2; Energy Flash (Joey Beltram) 122.68; Big Fun (Inner City) 120.2; Pacific State (808 State) 0; Rockit (Herbie Hancock) 111.4; The Bells (Jeff Mills) 132.1; Lights (Ellie Goulding) 119.84. 16 queries returned no hit under my strict `track:"" artist:""` syntax | verified (measured); coverage conclusion unverified |
| 7 | curl https://api.deezer.com/track/isrc:GBAAA8900115 and isrc:BEZ350800044 | Deezer API | Returns the same track by ISRC: Good Life bpm 121.2; Energy Flash bpm 122.68 | verified (measured) |
| 8 | curl https://api.deezer.com/track/0 | Deezer API | `{"error":{"type":"DataException","message":"no data","code":800}}` | verified (measured) |
| 9 | curl acousticbrainz.org/api/v1/high-level with nil MBID; acousticbrainz.org/, /download | AcousticBrainz | API returns 400 for a nil MBID; home and download pages return 200 | verified (measured) |
| 10 | WebSearch AcousticBrainz end and dumps | search results | Collection ended; dumps listed | reported |
| 11 | WebFetch acousticbrainz.org/download | AcousticBrainz | "29,460,584 submissions"; JSON dumps in 30 zstd archives; sample of 100,000; low-level CSV dumps (lowlevel, rhythm, tonal); deduplicated dump "Not yet available"; "With the discontinuation of AcousticBrainz"; no licence stated on the page | verified |
| 12 | WebFetch musicbrainz blog post "hard decision to end the project" | blog | 404 | dead end |
| 13 | WebFetch community.metabrainz.org thread 572828 | MetaBrainz forum | Thread from 2022-02-16; no shutdown date; "I'm hoping to work on it this month" (alastairp, 2022-03-01); dump not confirmed published | verified (forum; not an official date) |
| 14 | WebSearch GetSongBPM API docs and key | search results | Free; key required; backlink mandatory; base URL https://api.getsong.co/ | reported |
| 15 | curl getsongbpm.com/api and api.getsongbpm.com | GetSongBPM | 403 to curl and WebFetch | dead end |
| 16 | WebSearch GetSongBPM limits and response | search results | 3,000 requests per hour, key blocked for an hour when exceeded; song lookup returns tempo, time_sig, key_of, open_key; name-based | reported (secondary snippet of the vendor page) |
| 17 | WebSearch Deezer API terms caching | search results | Developer guidelines and FAQ point to the T&Cs; FAQ says caching "is not possible, unless there is a commercial agreement" (snippet) | reported |
| 18 | WebFetch developers.deezer.com/guidelines | Deezer | "Local Storage/Offline Storage of audio data is strictly forbidden." Nothing on metadata caching, time limits or commercial use on this page | verified |
| 19 | WebFetch support.deezer.com FAQ | Deezer | Redirected to a login page; not followed | dead end |
| 20 | WebFetch developers.deezer.com/api/track | Deezer | Login-gated; no field descriptions | dead end |
| 21 | curl musicbrainz.org/ws/2/recording search for the Derrick May track, with a generic User-Agent | MusicBrainz | 200; recordings include `isrcs` (BEZ350800105, and a second recording without ISRC) | verified (measured) |
| 22 | curl api.listenbrainz.org/1/status and /1/metadata/lookup | ListenBrainz | 410 at root; 401 "You need to provide an Authorization header." on lookup | verified (measured) |
| 23 | WebSearch ListenBrainz BPM/key endpoint | search results | No endpoint for tempo or key found | reported (absence) |
| 24 | WebSearch Spotify caching terms | search results | Developer Terms: no storing of Spotify Content "other than as strictly necessary"; ML use prohibited (forum-reported date 2023-05-08) | reported |
| 25 | WebSearch Discogs API terms restricted data | search results | Terms split CC0 data from Restricted Data; Restricted Data cannot be used commercially or passed to third parties; monthly CC0 dumps; 60 requests/minute authenticated (from an OpenAPI copy) | reported |
| 26 | WebFetch support.discogs.com API Terms; discogs.com/developers | Discogs | 403 | dead end |
| 27 | WebSearch Discogs tracklist fields | search results | Track object shows position, title, duration ("5:01" string), extraartists; no BPM or key field seen in any result | reported (no official docs read) |
| 28 | WebSearch Beatport API access | search results | v4 API gated to approved partners (third-party directory); catalogue has BPM and key (third-party) | reported |
| 29 | WebSearch Traxsource and Juno terms | search results | Traxsource ToS excerpt has no scraping clause in the snippets; WebFetch 403 | reported / dead end |
| 30 | WebFetch djtechtools.com 2026/06/02 farewell-juno-download | DJ TechTools | "Juno Download is gone. Not winding down, not on sale, just gone."; Juno Records still running | verified (secondary) |
| 31 | WebSearch Juno closure date | RA news | Shut down around 1 June 2026; customers can still download past purchases; points to Beatport and Traxsource | reported |
| 32 | WebSearch Tunebat ToS, API | search results | No official API (vendor claim); scrapers exist | reported |
| 33 | WebFetch tunebat.com ToS PDF | Tunebat | PDF body is compressed; no text readable | dead end |
| 34 | curl tunebat.com (WebFetch not used) | Tunebat | 403 to curl | dead end |
| 35 | WebSearch Bandcamp ToS scraping | search results | ToS incorporate an Acceptable Use and Content Moderation Policy; secondary reports say that policy bans scraping and text-and-data-mining (from January 2026) | reported (primary policy not read) |
| 36 | WebSearch tap tempo in Rekordbox, Serato, Traktor | search results | No vendor documentation found | dead end |
| 37 | WebFetch docs.lmms.io tap tempo | LMMS manual | "averages the last three taps"; "A gap of two seconds will reset the tap tempo back to 0 BPM."; three-tap averaging does not apply "when there is variation of more than 100 BPM" | verified (open-source app documentation) |
| 38 | WebSearch Ableton tap tempo tap count | search results | Live manual not found; Ableton's APC40 page says four taps to count in at 4/4; forum claims unverified | reported / unverified |
| 39 | WebSearch Million Song Dataset tempo and key; Kaggle Spotify dumps | search results | MSD tempo in BPM and key 0-11 from Echo Nest (CORGIS docs); Kaggle licence not found | reported |

## Findings
1. Spotify closed Audio Features and Audio Analysis to new apps from 27 November 2024: "new Web API use cases will no longer be able to access or use the following endpoints" [2]. Apps with existing extended access are unaffected [2]. Spotify docs in 2026 carry no replacement [3]. Not an option for a new app.
2. Deezer's track object has a numeric `bpm` field. It is 0 when unknown: 2 of 8 sampled electronic hits returned 0 (Derrick May "Strings Of Life", 808 State "Pacific State") [4][6]. Non-zero values look plausible for the tracks checked (Good Life 121.2; Energy Flash 122.68) [6][7]. Sample is 8 hits; not a coverage estimate.
3. Deezer tracks can be reached by ISRC: `GET /track/isrc:{ISRC}` returned the same track and bpm [7]. ISRC lookups need an ISRC, which Discogs release data did not show in any result I saw (not verified). Artist+title lookup is via `/search`, which did not hit 16 of 24 electronic queries under my strict field syntax; whether that is coverage or my query syntax is unverified [6].
4. Deezer's terms bar storing audio: "Local Storage/Offline Storage of audio data is strictly forbidden" [18]. Its FAQ reportedly says caching "is not possible, unless there is a commercial agreement" [17]. Whether BPM values (metadata, not audio) may be stored is not confirmed on any page I could read [18][17].
5. AcousticBrainz is discontinued; its download page lists 29,460,584 submissions as JSON and CSV dumps, a dedup dump "Not yet available", and no licence [11][13]. The site returns 200 but has no submission path [9][11]. Its data is a 2022 snapshot of mostly mainstream recordings; I did not verify its coverage of electronic vinyl.
6. MusicBrainz recording search works without a key and returns ISRCs and MBIDs [21]. It is a mapping tool, not a BPM source. I did not confirm that MusicBrainz core fields have no tempo or key (unverified; I believe they do not).
7. ListenBrainz needs an Authorization header for its metadata lookup [22] and no tempo/key endpoint turned up [23].
8. GetSongBPM is a name-based API. Key required, free, backlink mandatory; 3,000 requests per hour; returns `tempo`, `time_sig`, `key_of`, `open_key` [14][16]. Its own pages block curl and WebFetch [15], so these details are from search-result snippets (reported), not from the terms page.
9. Beatport's v4 API appears gated to approved partners and its catalogue carries BPM and key [28] (reported). Juno Download closed around 1 June 2026, with Juno Records still trading [30][31]. Traxsource's terms could not be read [29].
10. Bandcamp's terms incorporate an Acceptable Use policy that is reported to ban scraping and text-and-data-mining since January 2026 [35] (reported, primary policy not read). Bandcamp has no tempo or key field as far as I saw (unverified).
11. Tunebat has no official API [32] and its ToS PDF could not be read [33]; scraping it is widespread but its terms could not be checked.
12. Discogs: no BPM or key field appeared in any API description I could reach [27] (official docs were 403 [26]). Discogs Restricted Data may not be used commercially or passed to third parties [25] (reported). Discogs is not a BPM source.
13. Million Song Dataset tempo and key come from The Echo Nest, tempo in BPM and key 0-11 [39] (reported). It is a 2011-era snapshot of popular music, with no licence check for Kaggle re-uploads [39]. Spotify-derived Kaggle dumps are subject to Spotify's ban on storing content beyond what is strictly necessary [24] (reported).
14. Tap tempo: the open-source LMMS averages the last three taps, resets after a two-second gap, and ignores averaging when the tempo varies by more than 100 BPM [37] (verified, open-source documentation). I could not find Rekordbox, Serato or Traktor documentation for their tap algorithms [36]. Ableton's exact tap count is not documented in what I could reach [38].

## Options
| Source | Lookup key | Fields | Auth and limits | Storing allowed? | Likely coverage for obscure electronic vinyl | Verdict |
|---|---|---|---|---|---|---|
| Spotify Audio Features | Spotify track id | tempo, key, mode, time signature | Closed to new apps since 2024-11-27 [2] | Restricted [24] | n/a | No |
| Deezer track `bpm` | ISRC (exact) or search by artist+title | bpm (0 = unknown) | No key seen in probes; rate limits not checked [unverified] | Unclear: audio storage forbidden [18]; metadata caching "not possible" without agreement [17] (reported) | Mixed: 6 of 8 hits had values; mostly mainstream sample [6] | Try first, after a terms email |
| GetSongBPM | artist + title (name-based) | tempo, time_sig, key_of, open_key | Free key; 3,000 req/hour; backlink required [14][16] | Caching not confirmed | Unknown; name-based lookup may fail on obscure records | Try second; confirm terms |
| AcousticBrainz | MBID | low/high-level features (tempo, key in its extractor output: unverified) | Dumps only; no API for new data [11] | CC0 reported [10], not on the page | Poor: frozen 2022, mainstream-weighted | Offline only, not worth it |
| MusicBrainz | artist/title/ISRC to MBID | none for tempo or key (unverified) | Public API, identify user-agent | Yes (open data) | n/a for BPM | Use for IDs only |
| ListenBrainz | MBID | no tempo or key endpoint found [23] | Auth required [22] | n/a | n/a | No |
| Beatport catalogue | track id | BPM, key (reported) | Partner-gated (reported) [28] | Unknown | Strong for techno and house, if access | No unless partner |
| Traxsource / Juno | n/a | n/a | Juno closed [30]; Traxsource terms unread [29] | n/a | n/a | No |
| Bandcamp | n/a | none seen | Scraping reportedly banned [35] | n/a | n/a | No |
| Tunebat | name | BPM, key | No API; scraping unclear [32][33] | Unknown | Strong, unverified | No |
| Discogs | n/a | none | Restricted Data, no commercial use [25] | n/a | n/a | No |
| MSD / Kaggle Spotify dumps | id | tempo, key | Snapshot; licence unclear [39] | Spotify data restricted [24] | Poor for new vinyl | No |
| Tap tempo (user) | user taps | BPM | None | Yes, it is user-entered data | Full: any record | Fallback |
| Manual key entry (user) | user input | key, Camelot | None | Yes | Full | Fallback |

## Recommendation
Use Deezer first, then GetSongBPM, then the user's own tap tempo and key entry.

- Deezer: resolve the release's tracks by ISRC if the Discogs data has one, otherwise by search. Keep the bpm only when it is non-zero. Email Deezer about storing BPM values before shipping a cache, because the terms text I could read does not settle it.
- GetSongBPM: call only when Deezer returns 0 or no match. Confirm the caching and backlink terms with GetSongBPM first; the backlink is mandatory.
- Tap tempo and key: stored per user and per track, with a `source` field (`user`, `deezer`, `getsongbpm`), so the app never presents a user's guess as a vendor value.

Exact request I would make (Deezer, no key needed; ids come from the response):

```
GET https://api.deezer.com/search?q=track:"Good Life" artist:"Inner City"&limit=1
GET https://api.deezer.com/track/3133684     # id from the search result; read `bpm`
GET https://api.deezer.com/track/isrc:GBAAA8900115   # when the ISRC is known
```

Verified in this session: the first and third return bpm 121.2 for Good Life [6][7]. The second is the documented id form and was checked with a 2205360757 id [5].

GetSongBPM (needs a key from the vendor, not from this file): `GET https://api.getsong.co/search/?type=song&lookup=<artist> <title>&api_key=KEY`. The path is unverified; confirm it in the vendor docs before coding.

What would change this: a written Deezer answer allowing BPM storage (then cache by track id); a GetSongBPM answer that forbids caching (then call it once per track and drop results); a Discogs field for ISRC (then ISRC lookups become reliable).

## Not verified / open questions
- Deezer rate limits and whether `bpm` is filled for obscure techno: the 8-hit sample is too small. Measure on the real collection (first 200 tracks, count zeros).
- Whether Deezer's terms allow storing metadata (BPM) at all. Only the audio ban and a secondary FAQ snippet were read. Ask Deezer.
- GetSongBPM terms on caching, its exact endpoint paths and coverage. Its pages returned 403.
- Discogs: whether any track or release field carries BPM or key, and whether Discogs gives ISRCs. Official docs returned 403.
- Beatport and Traxsource terms, and Tunebat's terms (PDF unreadable).
- Rekordbox, Serato and Traktor tap tempo averaging (no vendor docs reached); Ableton tap count.
- Bandcamp's primary Acceptable Use policy text (secondary reports only).
- MusicBrainz core schema for tempo or key (believed absent, not checked).
- Deezer API rate limit: the value I recall (50 requests per 5 seconds per IP) is not verified; check the Deezer API terms before the first batch.
