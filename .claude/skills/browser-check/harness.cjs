// Helpers for driving the app in headless Chromium. Use from a script in the
// scratchpad:  const h = require('<repo>/.claude/skills/browser-check/harness.cjs');
// Playwright and Chromium are pre-installed in cloud sessions; do not install them.
const { chromium } = require('playwright');

const BASE = process.env.APP_URL || 'http://127.0.0.1:8080';
const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  smallPhone: { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1440, height: 900 } },
  laptop: { viewport: { width: 1280, height: 720 } },
};

/** A minimal resolved track, so nothing needs expanding or searching. */
function track(source, n, artist, title, extra = {}) {
  return {
    id: `${source}-${9000 + n}-A1`, title, artist, album: title, year: 1990 + (n % 10),
    genre: n % 2 ? 'Techno' : 'Electro', label: 'Test Label', duration: 300 + n * 10,
    coverUrl: '', coverUrls: [], youtubeId: 'dQw4w9WgXcQ', youtubeCandidates: [],
    discogsReleaseId: 9000 + n, discogsTrackPosition: 'A1', country: 'US',
    workingStatus: 'working', source, ...extra,
  };
}

/**
 * Open the app.
 *   size:      a key of SIZES, or a Playwright context options object
 *   demo:      load the built-in demo crate (?demo). Real searches hit the live backend.
 *   seed:      { collection: Track[], wantlist: Track[], playlists: UserPlaylist[] } put in
 *              localStorage before load. Seeding ALWAYS blocks the backend (see below).
 *   offline:   block every Supabase call. Forced on when seeding, so test rows can never be
 *              written to the live database.
 *   scale:     deviceScaleFactor (2 for a screenshot a person will look at).
 */
async function open({ size = 'phone', demo = false, seed = null, offline = false, scale = 1, colorScheme } = {}) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const opts = typeof size === 'string' ? SIZES[size] : size;
  const context = await browser.newContext({ ...opts, deviceScaleFactor: scale, colorScheme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // Network noise, plus the app's own (correct) report that a cloud save
    // failed, which is expected whenever the backend is blocked.
    if (m.type() === 'error' && !/Failed to load resource|net::|ERR_|doubleclick|googleads|Permissions policy|track-cache upsert chunk/i.test(m.text())) {
      errors.push(`console: ${m.text().slice(0, 240)}`);
    }
  });
  if (seed || offline) {
    await page.route('**/functions/v1/**', (r) => r.abort());
    await page.route('**/rest/v1/**', (r) => r.abort());
  }
  if (seed) {
    await page.addInitScript((s) => {
      if (s.collection) localStorage.setItem('csv_collection', JSON.stringify(s.collection));
      if (s.wantlist) localStorage.setItem('csv_wantlist', JSON.stringify(s.wantlist));
      if (s.playlists) localStorage.setItem('discogs_stream_user_playlists_v1', JSON.stringify(s.playlists));
    }, seed);
  }
  await page.goto(BASE + (demo ? '/?demo' : '/'), { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const start = page.getByRole('button', { name: /start listening/i });
  if (await start.count()) { await start.first().click(); await page.waitForTimeout(1200); }
  return { browser, context, page, errors };
}

/** Phone: open the slide-in playlist panel. (Desktop shows the panel docked; no call needed.) */
async function openPanel(page) {
  await page.getByRole('button', { name: 'Open playlist' }).click();
  await page.waitForTimeout(800);
}

/** Horizontal overflow of the page in px (0 is the goal). */
const overflowX = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

module.exports = { BASE, SIZES, track, open, openPanel, overflowX };
