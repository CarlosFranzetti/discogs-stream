import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { verifySession } from "../_shared/session.ts";

import { confirmedStamp } from "./stamp.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DISCOGS_CONSUMER_KEY = Deno.env.get('DISCOGS_CONSUMER_KEY')!;
const DISCOGS_CONSUMER_SECRET = Deno.env.get('DISCOGS_CONSUMER_SECRET')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

interface AuthContext {
  username: string;
  access_token: string;
  access_token_secret: string;
}

async function loadTokensByUsername(username: string): Promise<AuthContext | null> {
  const { data, error } = await supabase
    .from('user_tokens')
    .select('username, discogs_token, discogs_secret')
    .eq('username', username)
    .maybeSingle();
  if (error || !data) return null;
  return {
    username: data.username,
    access_token: data.discogs_token,
    access_token_secret: data.discogs_secret,
  };
}

// Identity comes only from a verified session (tokens never leave the server);
// the username is taken from the verified claims, never from the request body.
async function resolveAuth(body: Record<string, unknown>): Promise<AuthContext | null> {
  const session = typeof body.session === 'string' ? body.session : null;
  if (!session) return null;
  const claims = await verifySession(session);
  if (!claims) return null;
  return await loadTokensByUsername(claims.username);
}

const MAX_PAGE = 100000;
const MAX_PER_PAGE = 100;

// Positive integer within [1, max]; `undefined`/`null` yields the fallback,
// anything else out of range (or not an integer) yields null.
function boundedInt(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined || value === null || value === '') return fallback;
  const n = typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > max) return null;
  return n;
}

function parseReleaseId(value: unknown): number | null {
  const n = typeof value === 'string' && /^\d{1,12}$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) return null;
  return n;
}

// Sleep helper for rate-limit backoff.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function discogsFetch(url: string, oauthHeader: string, attempt = 0): Promise<Response> {
  const resp = await fetch(url, {
    headers: { 'Authorization': oauthHeader, 'User-Agent': 'DiscogsRadio/1.0' },
  });
  if (resp.status === 429 && attempt < 4) {
    const retryAfter = Number(resp.headers.get('Retry-After')) || (2 ** attempt);
    await sleep(retryAfter * 1000);
    return discogsFetch(url, oauthHeader, attempt + 1);
  }
  return resp;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const action: string = body?.action || '';
    const params = body?.params || {};

    // `identity` is the one action that may run before tokens are persisted
    // (called once during the OAuth callback to fetch the canonical username).
    if (action === 'identity') {
      const access_token = String(body.access_token || '');
      const access_token_secret = String(body.access_token_secret || '');
      if (!access_token || !access_token_secret) {
        return jsonErr('identity requires access_token + access_token_secret', 400);
      }
      const oauthHeader = generateOAuthHeader(access_token, access_token_secret);
      const response = await discogsFetch('https://api.discogs.com/oauth/identity', oauthHeader);
      if (!response.ok) return upstreamFailure('identity', response);
      const data = await response.json();
      return json(data);
    }

    const auth = await resolveAuth(body);
    if (!auth) {
      return jsonErr('Unauthorized — session expired or invalid', 401);
    }
    const { username, access_token, access_token_secret } = auth;
    const oauthHeader = generateOAuthHeader(access_token, access_token_secret);
    const userPath = encodeURIComponent(username);

    // Validate numeric inputs before they reach a cache key or an upstream URL.
    const page = boundedInt(params?.page, 1, MAX_PAGE);
    const perPage = boundedInt(params?.per_page, action === 'collection_full' || action === 'wantlist_full' ? 100 : 50, MAX_PER_PAGE);
    if (page === null || perPage === null) return jsonErr('invalid_params', 400);
    let releaseId = 0;
    if (action === 'release') {
      const parsed = parseReleaseId(params?.release_id);
      if (parsed === null) return jsonErr('invalid_params', 400);
      releaseId = parsed;
    }

    // Caching for read-only single-page actions.
    const cacheableActions = ['collection', 'wantlist', 'orders', 'release'];
    let cacheKey = '';
    if (cacheableActions.includes(action)) {
      const keyParams = action === 'release' ? { release_id: releaseId } : { page, per_page: perPage };
      cacheKey = `discogs:${username}:${action}:${JSON.stringify(keyParams)}`;
      const { data: cachedData } = await supabase
        .from('search_cache')
        .select('results')
        .eq('query', cacheKey)
        .gt('expires_at', new Date().toISOString())
        .limit(1)
        .maybeSingle();
      if (cachedData) return json(cachedData.results);
    }

    if (action === 'whoami') {
      // Used by client after page refresh to confirm the session is still valid.
      return json({ username });
    }

    if (action === 'sync_status') {
      // Read last_sync_at / last_rescan_at for the session's user (user_tokens is
      // RLS-locked to service_role, so the browser can't read it directly).
      const { data } = await supabase
        .from('user_tokens')
        .select('last_sync_at, last_rescan_at')
        .eq('username', username)
        .maybeSingle();
      return json({
        lastSyncAt: data?.last_sync_at ?? null,
        lastRescanAt: data?.last_rescan_at ?? null,
      });
    }

    if (action === 'stamp_sync') {
      const stamp = new Date().toISOString();
      const { data, error } = await supabase
        .from('user_tokens')
        .update({ last_sync_at: stamp })
        .eq('username', username)
        .select('last_sync_at')
        .single();
      if (!confirmedStamp(stamp, data?.last_sync_at, error)) return jsonErr('stamp_sync_failed', 500);
      return json({ ok: true });
    }

    // `soft_delete_releases` covers every list unless a `source` is given;
    // `soft_delete_source_releases` always needs one.
    if (action === 'soft_delete_releases' || action === 'soft_delete_source_releases') {
      // Flip working_status='non_working' for releases removed remotely (D-05).
      const releaseIds = Array.isArray(params?.release_ids)
        ? (params.release_ids as number[]).filter((n) => Number.isFinite(n))
        : [];
      if (releaseIds.length === 0) return json({ ok: true, softDeleted: 0 });
      // Optional `source` limits the update to that list's rows (a release that
      // moved from wantlist to collection keeps its collection rows). Clients
      // that send none keep the old all-sources behaviour.
      const rawSource = params?.source;
      if (rawSource !== undefined && rawSource !== null && rawSource !== 'collection' && rawSource !== 'wantlist') {
        return jsonErr('invalid_source', 400);
      }
      if (action === 'soft_delete_source_releases' && !rawSource) return jsonErr('invalid_source', 400);
      let update = supabase
        .from('discogs_track_cache')
        .update({ working_status: 'non_working' })
        .eq('owner_key', username)
        .in('release_id', releaseIds);
      if (rawSource) update = update.eq('source', rawSource);
      const { error } = await update;
      if (error) return jsonErr('soft_delete_failed', 500);
      return json({ ok: true, softDeleted: releaseIds.length });
    }

    if (action === 'collection') {
      const url = `https://api.discogs.com/users/${userPath}/collection/folders/0/releases?page=${page}&per_page=${perPage}`;
      const response = await discogsFetch(url, oauthHeader);
      if (!response.ok) return upstreamFailure('collection', response);
      const data = await response.json();
      await cacheInsert(cacheKey, data, 60 * 60 * 1000);
      return json(data);
    }

    if (action === 'wantlist') {
      const url = `https://api.discogs.com/users/${userPath}/wants?page=${page}&per_page=${perPage}`;
      const response = await discogsFetch(url, oauthHeader);
      if (!response.ok) return upstreamFailure('wantlist', response);
      const data = await response.json();
      await cacheInsert(cacheKey, data, 60 * 60 * 1000);
      return json(data);
    }

    if (action === 'collection_full' || action === 'wantlist_full') {
      // Paginated full-fetch — returns the union of all pages.
      // Pace at ~50 req/min (Discogs OAuth limit is 60/min) — wait 1.2s between calls.
      const releasesKey = action === 'collection_full' ? 'releases' : 'wants';
      const pathFragment = action === 'collection_full'
        ? `users/${userPath}/collection/folders/0/releases`
        : `users/${userPath}/wants`;

      const collected: unknown[] = [];
      let fullPage = 1;
      let totalPages = 1;
      while (fullPage <= totalPages) {
        const url = `https://api.discogs.com/${pathFragment}?page=${fullPage}&per_page=${perPage}`;
        const response = await discogsFetch(url, oauthHeader);
        if (!response.ok) return upstreamFailure(`${action} page ${fullPage}`, response);
        const data = await response.json();
        totalPages = data?.pagination?.pages || 1;
        const items = data?.[releasesKey] || [];
        collected.push(...items);
        if (fullPage >= totalPages) break;
        fullPage += 1;
        await sleep(1200); // rate-limit-safe pacing (D-08, REQ-C7)
      }

      return json({ [releasesKey]: collected, pagination: { pages: totalPages, items: collected.length } });
    }

    if (action === 'orders') {
      const url = `https://api.discogs.com/marketplace/orders?page=${page}&per_page=${perPage}&status=Shipped`;
      const response = await discogsFetch(url, oauthHeader);
      if (!response.ok) return json({ orders: [] });
      const data = await response.json();
      await cacheInsert(cacheKey, data, 60 * 60 * 1000);
      return json(data);
    }

    if (action === 'release') {
      const url = `https://api.discogs.com/releases/${releaseId}`;
      const response = await discogsFetch(url, oauthHeader);
      if (!response.ok) return upstreamFailure('release', response);
      const data = await response.json();
      await cacheInsert(cacheKey, data, 24 * 60 * 60 * 1000);
      return json(data);
    }

    if (action === 'search_youtube') {
      const artist = params?.artist || '';
      const title = params?.title || '';
      const query = `${artist} ${title}`;
      return json({
        search_query: query,
        youtube_search_url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      });
    }

    return jsonErr('Invalid action', 400);
  } catch (error) {
    console.error('Discogs API error:', error instanceof Error ? error.name : 'unknown');
    return jsonErr('server_error', 500);
  }
});

// Logs the upstream status only (never the response body) and returns a stable code.
function upstreamFailure(what: string, response: Response): Response {
  console.error(`Discogs upstream failure: ${what} status=${response.status}`);
  return jsonErr('upstream_error', 502);
}

async function cacheInsert(key: string, results: unknown, ttlMs: number) {
  if (!key) return;
  await supabase.from('search_cache').insert({
    query: key,
    results,
    expires_at: new Date(Date.now() + ttlMs).toISOString(),
  });
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
function jsonErr(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function generateOAuthHeader(token: string, tokenSecret: string): string {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const signature = `${encodeURIComponent(DISCOGS_CONSUMER_SECRET)}&${encodeURIComponent(tokenSecret)}`;
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: DISCOGS_CONSUMER_KEY,
    oauth_nonce: nonce,
    oauth_signature: signature,
    oauth_signature_method: 'PLAINTEXT',
    oauth_timestamp: timestamp,
    oauth_token: token,
    oauth_version: '1.0',
  };
  const headerParts = Object.entries(oauthParams)
    .map(([key, value]) => `${key}="${encodeURIComponent(value)}"`)
    .join(', ');
  return `OAuth ${headerParts}`;
}
