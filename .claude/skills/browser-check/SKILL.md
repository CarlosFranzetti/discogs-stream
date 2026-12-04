---
name: browser-check
description: Run this app in a real headless browser to check a UI change at phone and desktop sizes, take screenshots, or reproduce a UI bug. Use whenever a change touches components, layout or styles and before saying a UI change works.
---

# Browser check

Drive the real app in headless Chromium. Unit tests do not catch layout, portal-mount or touch problems; several real bugs in this project (a blank queue, a 480px cap squeezing the desktop workspace) were only visible this way.

## Steps

1. Start the dev server: `.claude/skills/browser-check/dev-server.sh start`
   It installs dependencies if missing, writes a git-ignored `.env` with the two public client values taken from the live site, and serves on `http://127.0.0.1:8080`.
2. Write a short script in the scratchpad (never in the repo) that requires [harness.cjs](harness.cjs), and run it with `node`. Minimal example:

   ```js
   const h = require('/home/user/discogs-stream/.claude/skills/browser-check/harness.cjs');
   (async () => {
     const { browser, page, errors } = await h.open({ size: 'phone', demo: true, offline: true });
     await h.openPanel(page);
     console.log('rows mounted:', await page.locator('[data-index]').count());
     console.log('overflow px:', await h.overflowX(page), 'errors:', errors);
     await page.screenshot({ path: 'panel.png' });
     await browser.close();
   })();
   ```
3. Look at the screenshot with the Read tool. Check phone (390×844) AND desktop (1440×900) when the change could affect both: the desktop workspace appears at 1024px and wider.
4. Stop the server when done: `.claude/skills/browser-check/dev-server.sh stop` (also removes the `.env` it wrote).

## Choosing the data

- `demo: true` loads the built-in 25-record crate (collection only). Without `offline`, searches go to the live backend and are real.
- `seed: { collection, wantlist, playlists }` puts tracks in localStorage. Build them with `h.track('collection', 1, 'Artist', 'Title')`. Needed for anything that depends on BOTH sources (the All / Collection / Wantlist switch). Seeding always blocks backend calls.
- Never let a test write to the live database: any run with made-up tracks must be seeded or `offline`.

## Finding things on the page

- Phone panel button: role `button`, name `Open playlist`. Desktop: region `Workspace`; mode buttons `Crate` / `Decks`.
- Queue rows: `[data-index]` (virtualized: about 20 mount, however long the list). Editor rows: `[data-row]`.
- Source switch: role `group`, name `Show tracks from`. Decks: regions `Deck A` / `Deck B`, sliders `Deck A platter`, the crossfader slider.
- Drag reorder in the editor: buttons named `Reorder …`; drive with `page.mouse` (down, several small moves, up) or CDP `Input.dispatchTouchEvent` for touch.

## Limits to state in the report

- **YouTube does not play from the cloud sandbox.** Every embed answers "Video unavailable", for the single player and the decks alike. Loading, layout, volume routing and controls can be checked; audible playback, time advancing and seeking cannot. Say so; do not report playback as verified.
- Headless Chromium is not Safari and touch emulation is not a finger. iPhone behaviour (keyboard, safe areas, momentum scroll, lock screen) needs a real device.
- With a placeholder `.env` or `offline`, tracks without a `youtubeId` fail to resolve and the player auto-skips them every few seconds; seed tracks with a `youtubeId` to keep the queue still.
