import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const profile = await mkdtemp(join(tmpdir(), 'stream-decks-'));
const result = Promise.withResolvers();
const server = await createServer({
  server: { port: 5173, hmr: false, open: false },
  plugins: [{
    name: 'local-deck-test',
    configureServer(vite) {
      vite.middlewares.use('/deck-test-result', (req, res) => {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => { res.end(); result.resolve(body); });
      });
    },
  }],
});
let browser;
let timer;
try {
  if (server.config.server.host !== 'localhost') throw Error('Expected localhost development host');
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string' || !['127.0.0.1', '::1'].includes(address.address))
    throw Error('Expected a loopback listener');
  console.log('Verified Vite loopback binding', address.address);
  const url = server.resolvedUrls.local[0] + 'scripts/deck-test.html';
  browser = spawn(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--mute-audio', '--no-first-run', '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required', '--window-size=1366,850',
    '--user-data-dir=' + profile, url,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  browser.on('error', result.reject);
  browser.on('exit', code => result.reject(new Error('Browser exited ' + code)));
  timer = setTimeout(() => result.reject(new Error('Deck test timed out')), 45000);
  const report = await result.promise;
  const timing = /^PASS (\d{1,5})$/.exec(report);
  if (!timing) throw new Error(report);
  console.log('Cue replay to playing event (ms):', timing[1]);
  console.log('PASS: two WAV clocks, measured pitch and live reset, independent stereo faders and master, post-EQ cue isolation, six EQ controls, filter response, stereo channel identity, mono output guard, split cue levels and switching, held nudge replacement, reset, context suspend and manual recovery, cue interruption, latch, live eject, 29 short workspace targets, hide and restore during preview and playback, bad and valid file swaps, split source guard, unavailable library track');
} finally {
  clearTimeout(timer);
  browser?.kill();
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 4 });
}
