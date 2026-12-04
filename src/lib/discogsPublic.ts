/**
 * Shared, prioritised, rate-limited client for the `discogs-public` edge function.
 *
 * Why this exists: three independent hooks (release expander, cover-art scraper,
 * wantlist prices) used to call the function with no shared pacing. Together
 * they exceeded Discogs' rate limit, release lookups failed in a row, nothing
 * backed off and low-value price lookups starved the lookups that matter.
 *
 * Rules: one request in flight; high > normal > low, FIFO within a priority;
 * identical requests share one promise; a server cache hit (`x-cache: hit`)
 * costs no Discogs quota so the next request starts at once, otherwise we wait
 * `minGapMs`; 429 (Retry-After, clamped 5-120s) pauses the whole queue and
 * retries at the front of its priority. 502/503/504/network errors/20s timeouts
 * pause the queue for a step that belongs to the entry (5s, 10s, 20s by its own
 * attempt count, never above 60s) and retry at the front, at most 3 attempts;
 * the step never carries from one entry to the next. An entry that exhausts its
 * attempts is rejected and leaves only a short (5s) shared pause. Other 4xx
 * reject immediately. While paused, low-priority entries older than 60s are dropped.
 */

export type DiscogsPriority = 'high' | 'normal' | 'low';
export type DiscogsPublicRequest = { release_id: number } | { path: string };

export class DiscogsPublicError extends Error {
  status: number; // 0 = network error / dropped
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DiscogsPublicError';
    this.status = status;
  }
}

type Overrides = Partial<{
  fetch: typeof fetch;
  now: () => number;
  setTimeout: typeof setTimeout;
  minGapMs: number;
}>;

interface Entry {
  key: string;
  request: DiscogsPublicRequest;
  priority: DiscogsPriority;
  order: number; // lower runs first within a priority; retries get negative values
  enqueuedAt: number;
  attempts: number;
  promise: Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

const RANK: Record<DiscogsPriority, number> = { high: 0, normal: 1, low: 2 };
const MAX_ATTEMPTS = 3;
const BACKOFF_BASE_MS = 5000;
const BACKOFF_MAX_MS = 60_000;
const FAILED_ENTRY_PAUSE_MS = 5000;
const REQUEST_TIMEOUT_MS = 20_000;
const STALE_LOW_MS = 60_000;

let cfg: Required<Overrides> = defaults();
let queue: Entry[] = [];
let byKey = new Map<string, Entry>();
let inFlight: Entry | null = null;
let pausedUntil = 0;
let nextAllowedAt = 0;
let seq = 0;
let frontSeq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function defaults(): Required<Overrides> {
  // Looked up lazily so vi.useFakeTimers() installed after import is honoured.
  return {
    fetch: ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init)) as typeof fetch,
    now: () => Date.now(),
    setTimeout: ((fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms)) as typeof setTimeout,
    minGapMs: 1100,
  };
}

export function __configureDiscogsPublic(overrides: Overrides): void {
  __resetDiscogsPublic();
  cfg = { ...cfg, ...overrides };
}

export function __resetDiscogsPublic(): void {
  if (timer !== null) globalThis.clearTimeout(timer);
  timer = null;
  queue = [];
  byKey = new Map();
  inFlight = null;
  pausedUntil = 0;
  nextAllowedAt = 0;
  seq = 0;
  frontSeq = 0;
  cfg = defaults();
}

export function discogsPublicStatus(): { queued: number; inFlight: number; pausedUntil: number } {
  return { queued: queue.length, inFlight: inFlight ? 1 : 0, pausedUntil };
}

function keyOf(r: DiscogsPublicRequest): string {
  return 'release_id' in r ? `r:${r.release_id}` : `p:${r.path}`;
}

export function discogsPublic<T = unknown>(
  request: DiscogsPublicRequest,
  priority: DiscogsPriority = 'normal',
): Promise<T> {
  const key = keyOf(request);
  const existing = byKey.get(key);
  if (existing) {
    if (RANK[priority] < RANK[existing.priority]) existing.priority = priority;
    return existing.promise as Promise<T>;
  }
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => { resolve = res; reject = rej; });
  const entry: Entry = {
    key, request, priority, order: seq++, enqueuedAt: cfg.now(),
    attempts: 0, promise, resolve, reject,
  };
  byKey.set(key, entry);
  queue.push(entry);
  pump();
  return promise as Promise<T>;
}

function settle(entry: Entry, fn: () => void): void {
  byKey.delete(entry.key);
  fn();
}

function pickNext(): Entry | null {
  let best: Entry | null = null;
  for (const e of queue) {
    if (!best || RANK[e.priority] < RANK[best.priority] ||
      (e.priority === best.priority && e.order < best.order)) best = e;
  }
  return best;
}

function schedule(ms: number): void {
  if (timer !== null) globalThis.clearTimeout(timer);
  timer = cfg.setTimeout(() => { timer = null; pump(); }, Math.max(0, ms));
}

function pump(): void {
  if (inFlight) return;
  if (timer !== null) { globalThis.clearTimeout(timer); timer = null; }
  const now = cfg.now();
  const paused = pausedUntil > now;

  if (paused) {
    for (const e of [...queue]) {
      if (e.priority === 'low' && now - e.enqueuedAt > STALE_LOW_MS) {
        queue.splice(queue.indexOf(e), 1);
        settle(e, () => e.reject(new DiscogsPublicError('dropped: queue congested', 0)));
      }
    }
  }
  if (queue.length === 0) return;

  const wait = Math.max(pausedUntil, nextAllowedAt) - now;
  if (wait > 0) {
    let wake = wait;
    if (paused) {
      for (const e of queue) {
        if (e.priority === 'low') wake = Math.min(wake, e.enqueuedAt + STALE_LOW_MS + 1 - now);
      }
    }
    schedule(wake);
    return;
  }

  const next = pickNext()!;
  queue.splice(queue.indexOf(next), 1);
  void run(next);
}

function pauseFor(ms: number): void {
  pausedUntil = Math.max(pausedUntil, cfg.now() + ms);
}

/** Pause step for one failed attempt of this entry; independent of other entries. */
function backoffMs(entry: Entry): number {
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (entry.attempts - 1));
}

function failAttempt(entry: Entry, err: DiscogsPublicError): void {
  pauseFor(entry.attempts >= MAX_ATTEMPTS ? FAILED_ENTRY_PAUSE_MS : backoffMs(entry));
  retryOrFail(entry, err);
}

function retryOrFail(entry: Entry, err: DiscogsPublicError): void {
  inFlight = null;
  if (entry.attempts >= MAX_ATTEMPTS) {
    settle(entry, () => entry.reject(err));
  } else {
    entry.order = --frontSeq; // back to the front of its priority
    queue.push(entry);
  }
  pump();
}

async function run(entry: Entry): Promise<void> {
  inFlight = entry;
  entry.attempts++;
  const url = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/discogs-public`;
  const ctl = new AbortController();
  let tid: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    tid = cfg.setTimeout(() => {
      ctl.abort();
      rej(new DiscogsPublicError('discogs-public request timed out', 0));
    }, REQUEST_TIMEOUT_MS);
  });
  timeout.catch(() => {}); // a late timeout after settle must not surface as unhandled
  const stopTimer = () => { if (tid !== undefined) globalThis.clearTimeout(tid); };
  let res: Response;
  try {
    const req = cfg.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry.request),
      signal: ctl.signal,
    });
    req.catch(() => {}); // the abandoned fetch rejects on abort
    res = await Promise.race([req, timeout]);
  } catch (e) {
    stopTimer();
    failAttempt(entry, e instanceof DiscogsPublicError ? e
      : new DiscogsPublicError(e instanceof Error ? e.message : 'network error', 0));
    return;
  }

  if (res.status === 429) {
    stopTimer();
    const secs = Number(res.headers.get('Retry-After'));
    const clamped = Math.min(120, Math.max(5, Number.isFinite(secs) && secs > 0 ? secs : 30));
    pauseFor(clamped * 1000);
    retryOrFail(entry, new DiscogsPublicError('Discogs rate limit (429)', 429));
    return;
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    stopTimer();
    failAttempt(entry, new DiscogsPublicError(`discogs-public upstream error (${res.status})`, res.status));
    return;
  }

  // Final outcome for this request (success or non-retryable error).
  nextAllowedAt = res.headers.get('x-cache') === 'hit' ? cfg.now() : cfg.now() + cfg.minGapMs;
  let outcome: () => void;
  if (res.ok) {
    try {
      const body: unknown = await Promise.race([res.json(), timeout]);
      outcome = () => entry.resolve(body);
    } catch (e) {
      if (e instanceof DiscogsPublicError) {
        stopTimer();
        failAttempt(entry, e);
        return;
      }
      outcome = () => entry.reject(new DiscogsPublicError('invalid JSON from discogs-public', res.status));
    }
  } else {
    outcome = () => entry.reject(new DiscogsPublicError(`discogs-public error (${res.status})`, res.status));
  }
  stopTimer();
  inFlight = null;
  settle(entry, outcome);
  pump();
}
