import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'x-cache, x-discogs-ratelimit-remaining, retry-after',
};

const DISCOGS_CONSUMER_KEY = Deno.env.get('DISCOGS_CONSUMER_KEY')!;
const DISCOGS_CONSUMER_SECRET = Deno.env.get('DISCOGS_CONSUMER_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Discogs app auth goes in the Authorization header (never the URL), so every
// request gets the authenticated rate tier and credentials cannot be echoed
// back in response bodies or land in logs. The secret is included when
// configured; otherwise key-only.
function discogsAuthHeader(): string {
  return DISCOGS_CONSUMER_SECRET
    ? `Discogs key=${DISCOGS_CONSUMER_KEY}, secret=${DISCOGS_CONSUMER_SECRET}`
    : `Discogs key=${DISCOGS_CONSUMER_KEY}`;
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

type DiscogsFetchResult =
  // Discogs payloads are proxied, not modelled: the shape differs per endpoint.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { ok: true; data: any; remaining: string | null }
  | { ok: false; response: Response };

// The single place that talks to api.discogs.com. Both the path handler and
// the release handler go through here so their upstream status handling
// cannot drift apart. Upstream errors are returned as ready-made Responses
// (429 / 404 / 502) rather than thrown; only genuine bugs reach the outer
// catch (500).
async function fetchDiscogs(
  discogsPath: string,
  notFoundMessage: string,
): Promise<DiscogsFetchResult> {
  const response = await fetch(`https://api.discogs.com${discogsPath}`, {
    headers: {
      'User-Agent': 'DiscogsRadio/1.0',
      'Authorization': discogsAuthHeader(),
    },
  });

  if (response.status === 429) {
    const upstreamRetry = (response.headers.get('Retry-After') || '').trim();
    const retryAfter = /^\d+$/.test(upstreamRetry) ? upstreamRetry : '30';
    return {
      ok: false,
      response: jsonResponse({ error: 'rate_limited' }, 429, { 'Retry-After': retryAfter }),
    };
  }

  if (response.status === 404) {
    return { ok: false, response: jsonResponse({ error: notFoundMessage }, 404) };
  }

  if (!response.ok) {
    let bodyText = '';
    try {
      bodyText = await response.text();
    } catch {
      // ignore: body is only used for the log line
    }
    console.error(`Discogs upstream error: status=${response.status} body=${bodyText.slice(0, 200)}`);
    return {
      ok: false,
      response: jsonResponse({ error: 'discogs_upstream_error', status: response.status }, 502),
    };
  }

  const data = await response.json();
  return {
    ok: true,
    data,
    remaining: response.headers.get('X-Discogs-Ratelimit-Remaining'),
  };
}

// Strict whitelist of query params accepted for /database/search. Arbitrary
// user query strings are never passed through — only these keys are re-emitted,
// in this fixed order (which also makes the cache key deterministic).
const ALLOWED_SEARCH_PARAMS = ['q', 'type', 'genre', 'style', 'year', 'format', 'per_page'] as const;

function buildSearchQuery(rawQueryString: string): string {
  const incoming = new URLSearchParams(rawQueryString);
  const out = new URLSearchParams();
  for (const key of ALLOWED_SEARCH_PARAMS) {
    const value = incoming.get(key);
    if (value != null && value !== '') {
      // Clamp length defensively; Discogs search terms are short.
      out.set(key, value.slice(0, 200));
    }
  }
  return out.toString();
}

// Handles the optional `path` body param. Only two path shapes are permitted:
//   - /marketplace/stats/<digits>
//   - /database/search?<whitelisted params>
// Everything else is rejected with 400. Responses are proxied verbatim from
// Discogs (num_for_sale/lowest_price for stats, results[] for search) and
// cached for 24h under a normalized cache key, reusing the search_cache table.
async function handlePathRequest(path: string): Promise<Response> {
  const marketplaceMatch = /^\/marketplace\/stats\/(\d+)$/.exec(path);
  const isSearch = /^\/database\/search\?/.test(path);

  let discogsPath: string;
  if (marketplaceMatch) {
    discogsPath = `/marketplace/stats/${marketplaceMatch[1]}`;
  } else if (isSearch) {
    const rawQueryString = path.slice(path.indexOf('?') + 1);
    discogsPath = `/database/search?${buildSearchQuery(rawQueryString)}`;
  } else {
    return jsonResponse({ error: 'Path not allowed' }, 400);
  }

  const cacheKey = `discogs-public:path:${discogsPath}`;

  // 24h cache lookup — shared with the release_id path, keyed distinctly.
  const { data: cached } = await supabase
    .from('search_cache')
    .select('results')
    .eq('query', cacheKey)
    .gt('expires_at', new Date().toISOString())
    .limit(1)
    .maybeSingle();
  if (cached?.results) {
    return jsonResponse(cached.results, 200, { 'x-cache': 'hit' });
  }

  console.log(`Fetching public Discogs path: ${discogsPath}`);

  const result = await fetchDiscogs(discogsPath, 'Not found');
  if (!result.ok) return result.response;
  const data = result.data;

  // SECURITY (defence in depth): Discogs echoes the request query string back
  // inside pagination.urls. Credentials are no longer sent in the URL, but the
  // scrub stays in case that ever regresses. Strip it before the payload
  // reaches the cache or a client.
  if (data && typeof data === 'object' && data.pagination) {
    delete data.pagination.urls;
  }

  // Persist to 24h cache for the next caller.
  await supabase.from('search_cache').insert({
    query: cacheKey,
    results: data,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  const extra: Record<string, string> = { 'x-cache': 'miss' };
  if (result.remaining != null) extra['x-discogs-ratelimit-remaining'] = result.remaining;
  return jsonResponse(data, 200, extra);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 200,
      headers: corsHeaders
    });
  }

  try {
    const { release_id, path } = await req.json();

    // New: optional whitelisted path proxy (marketplace stats / database search).
    // Preserves the existing release_id contract below untouched.
    if (typeof path === 'string' && path.length > 0) {
      return await handlePathRequest(path);
    }

    if (!release_id) {
      throw new Error('release_id is required');
    }

    // 24h cache lookup — avoids hitting Discogs (60 req/min auth limit) for
    // releases already fetched recently by any user.
    const cacheKey = `discogs-public:release:${release_id}`;
    const { data: cached } = await supabase
      .from('search_cache')
      .select('results')
      .eq('query', cacheKey)
      .gt('expires_at', new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (cached?.results) {
      return jsonResponse(cached.results, 200, { 'x-cache': 'hit' });
    }

    console.log(`Fetching public Discogs release: ${release_id}`);

    // Fetch release data from Discogs public API
    const fetched = await fetchDiscogs(
      `/releases/${encodeURIComponent(String(release_id))}`,
      'Release not found',
    );
    if (!fetched.ok) return fetched.response;
    const data = fetched.data;

    // Return full release data (cover art + tracklist + videos)
    const result = {
      id: data.id,
      title: data.title,
      thumb: data.thumb,
      cover_image: data.images?.[0]?.uri || data.thumb,
      images: data.images?.map((img: { uri?: string; resource_url?: string; type?: string }) => ({
        uri: img.uri || img.resource_url || '',
        type: img.type,
      })),
      artists: data.artists?.map((a: { name: string }) => ({ name: a.name })),
      year: data.year,
      country: data.country,
      genres: data.genres,
      styles: data.styles,
      labels: data.labels?.map((l: { name: string }) => ({ name: l.name })),
      tracklist: data.tracklist?.map((t: { position?: string; title?: string; duration?: string; type_?: string; artists?: Array<{ name: string }> }) => ({
        position: t.position,
        title: t.title,
        duration: t.duration,
        type_: t.type_,
        artists: t.artists?.map((a: { name: string }) => ({ name: a.name })),
      })),
      videos: data.videos?.map((v: { uri?: string; url?: string; title?: string }) => ({
        uri: v.uri || v.url || '',
        title: v.title,
      })),
    };

    // Persist to 24h cache for the next caller.
    await supabase.from('search_cache').insert({
      query: cacheKey,
      results: result,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });

    const extra: Record<string, string> = { 'x-cache': 'miss' };
    if (fetched.remaining != null) extra['x-discogs-ratelimit-remaining'] = fetched.remaining;
    return jsonResponse(result, 200, extra);

  } catch (error) {
    console.error('Discogs public API error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
