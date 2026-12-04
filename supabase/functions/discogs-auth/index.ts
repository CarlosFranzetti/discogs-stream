import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DISCOGS_CONSUMER_KEY = Deno.env.get('DISCOGS_CONSUMER_KEY')!;
const DISCOGS_CONSUMER_SECRET = Deno.env.get('DISCOGS_CONSUMER_SECRET')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SESSION_SECRET = Deno.env.get('SESSION_SECRET') || SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ---------- Session token (HMAC-signed, opaque to client) ----------
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
  const s = btoa(String.fromCharCode(...bytes));
  return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacSign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(SESSION_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return b64url(new Uint8Array(sig));
}

export async function mintSession(username: string, ttlSeconds = 60 * 60 * 24 * 90): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({
    u: username,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  })));
  const sig = await hmacSign(payload);
  return `${payload}.${sig}`;
}

// Constant-time string comparison (lengths are compared first; the loop never
// exits early on a mismatching byte).
function timingSafeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

// The OAuth callback must return to one of the app's own origins, on `/`, with
// exactly the `discogs_callback=true` query and no fragment or credentials.
// Origins are matched exactly (no patterns). Further exact origins, such as a
// preview deployment or another local port, can be listed comma-separated in
// the DISCOGS_CALLBACK_ORIGINS function secret.
const CALLBACK_ORIGINS = new Set([
  'https://discogs-stream.vercel.app',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  ...(Deno.env.get('DISCOGS_CALLBACK_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(o)),
]);

// Returns the callback in canonical form (rebuilt from the parsed origin), or
// null when it is not one of ours. The canonical form is what is sent on, so
// the value that was checked and the value that is used cannot differ.
function canonicalCallbackUrl(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.username || u.password || u.hash) return null;
    if (u.pathname !== '/' || u.search !== '?discogs_callback=true') return null;
    if (!CALLBACK_ORIGINS.has(u.origin)) return null;
    return `${u.origin}/?discogs_callback=true`;
  } catch {
    return null;
  }
}

// Stable, client-safe error: `code` is returned to the caller, details are logged.
class AuthFailure extends Error {
  constructor(public code: string, public status = 502) {
    super(code);
  }
}

async function upstreamFailure(step: string, response: Response): Promise<AuthFailure> {
  await response.body?.cancel().catch(() => {});
  console.error(`Discogs auth upstream failure: ${step} status=${response.status}`);
  return new AuthFailure('upstream_error', 502);
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// ---------- Routes ----------
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get('action');

    if (action === 'request_token') {
      const callbackUrl = canonicalCallbackUrl(url.searchParams.get('callback_url') || '');
      if (!callbackUrl) {
        return jsonResponse({ error: 'invalid_callback_url' }, 400);
      }
      const requestTokenUrl = 'https://api.discogs.com/oauth/request_token';
      const oauthHeader = generateOAuthHeader('POST', requestTokenUrl, {}, '', '');

      const response = await fetch(requestTokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': oauthHeader,
          'User-Agent': 'DiscogsRadio/1.0',
        },
        body: `oauth_callback=${encodeURIComponent(callbackUrl)}`,
      });

      if (!response.ok) throw await upstreamFailure('request_token', response);

      const params = new URLSearchParams(await response.text());
      const oauth_token = params.get('oauth_token');
      const oauth_token_secret = params.get('oauth_token_secret');

      return new Response(JSON.stringify({
        oauth_token,
        oauth_token_secret,
        authorize_url: `https://discogs.com/oauth/authorize?oauth_token=${encodeURIComponent(oauth_token || '')}`,
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'access_token') {
      // Exchange verifier for access token, fetch identity, persist tokens, mint session.
      // Values are read from the JSON body first; the query string is still
      // accepted for older clients.
      const reqBody = await req.json().catch(() => ({} as Record<string, unknown>));
      const pick = (key: string): string => {
        const fromBody = reqBody?.[key];
        if (typeof fromBody === 'string' && fromBody) return fromBody;
        return url.searchParams.get(key) || '';
      };
      const oauth_token = pick('oauth_token');
      const oauth_token_secret = pick('oauth_token_secret');
      const oauth_verifier = pick('oauth_verifier');

      const accessTokenUrl = 'https://api.discogs.com/oauth/access_token';
      const oauthHeader = generateOAuthHeader('POST', accessTokenUrl, { oauth_verifier }, oauth_token, oauth_token_secret);

      const response = await fetch(accessTokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': oauthHeader,
          'User-Agent': 'DiscogsRadio/1.0',
        },
        body: `oauth_verifier=${encodeURIComponent(oauth_verifier)}`,
      });

      if (!response.ok) throw await upstreamFailure('access_token', response);

      const params = new URLSearchParams(await response.text());
      const access_token = params.get('oauth_token') || '';
      const access_token_secret = params.get('oauth_token_secret') || '';

      // Fetch identity to get the canonical username.
      const idHeader = generateOAuthHeader('GET', 'https://api.discogs.com/oauth/identity', {}, access_token, access_token_secret);
      const idResp = await fetch('https://api.discogs.com/oauth/identity', {
        headers: { 'Authorization': idHeader, 'User-Agent': 'DiscogsRadio/1.0' },
      });
      if (!idResp.ok) throw await upstreamFailure('identity', idResp);
      const identity = await idResp.json();
      const username: string = identity.username;
      if (!username) {
        console.error('Discogs auth: identity response had no username');
        throw new AuthFailure('upstream_error', 502);
      }

      // Persist tokens server-side (D-01, D-04).
      const { error: dbErr } = await supabase
        .from('user_tokens')
        .upsert({
          username,
          discogs_token: access_token,
          discogs_secret: access_token_secret,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'username' });
      if (dbErr) {
        console.error('user_tokens upsert error:', dbErr.code);
        throw new AuthFailure('persist_failed', 500);
      }

      const session = await mintSession(username);

      return new Response(JSON.stringify({
        username,
        session,
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'logout') {
      // Client-side session token is opaque; nothing server-side to revoke unless we
      // also wipe stored tokens. The body may carry a session for username extraction.
      const body = await req.json().catch(() => ({} as Record<string, unknown>));
      const session = String(body?.session || '');
      if (session) {
        const verified = await verifySession(session);
        if (verified) {
          await supabase.from('user_tokens').delete().eq('username', verified.username);
        }
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    if (error instanceof AuthFailure) {
      return jsonResponse({ error: error.code }, error.status);
    }
    console.error('Discogs auth error:', error instanceof Error ? error.name : 'unknown');
    return jsonResponse({ error: 'server_error' }, 500);
  }
});

async function verifySession(session: string): Promise<{ username: string } | null> {
  const parts = session.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = await hmacSign(payload);
  if (!timingSafeEqual(expected, sig)) return null;
  try {
    const decoded = JSON.parse(dec.decode(b64urlDecode(payload)));
    if (typeof decoded?.u !== 'string') return null;
    if (typeof decoded?.exp === 'number' && decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return { username: decoded.u };
  } catch {
    return null;
  }
}

function generateOAuthHeader(
  method: string,
  url: string,
  extraParams: Record<string, string> = {},
  token: string = '',
  tokenSecret: string = ''
): string {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomUUID().replace(/-/g, '');

  const oauthParams: Record<string, string> = {
    oauth_consumer_key: DISCOGS_CONSUMER_KEY,
    oauth_nonce: nonce,
    oauth_signature_method: 'PLAINTEXT',
    oauth_timestamp: timestamp,
    oauth_version: '1.0',
    ...extraParams,
  };
  if (token) oauthParams.oauth_token = token;

  const signature = `${encodeURIComponent(DISCOGS_CONSUMER_SECRET)}&${encodeURIComponent(tokenSecret)}`;
  oauthParams.oauth_signature = signature;

  const headerParts = Object.entries(oauthParams)
    .map(([key, value]) => `${key}="${encodeURIComponent(value)}"`)
    .join(', ');

  return `OAuth ${headerParts}`;
}
