import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { verifySession } from "../_shared/session.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

interface TrackCacheItem {
  owner_key: string;
  source: 'collection' | 'wantlist' | 'similar';
  track_id: string;
  release_id?: number | null;
  track_position?: string | null;
  artist: string;
  title: string;
  album?: string | null;
  genre?: string | null;
  label?: string | null;
  year?: number | null;
  country?: string | null;
  cover1?: string | null;
  cover2?: string | null;
  cover3?: string | null;
  cover4?: string | null;
  youtube1?: string | null;
  youtube2?: string | null;
  working_status?: 'working' | 'non_working' | 'pending';
  duration?: number | null;
}

// Write authorization: CSV imports use unguessable `csv-{uuid}` capability keys,
// so possession of the key IS the authorization. OAuth users' owner_key is their
// public Discogs username — guessable — so writes/deletes on those keys must
// prove ownership with a valid HMAC session for that exact username.
async function isAuthorizedOwner(ownerKey: string, session: unknown): Promise<boolean> {
  if (ownerKey.startsWith('csv-')) return true;
  const claims = await verifySession(typeof session === 'string' ? session : null);
  return !!claims && claims.username === ownerKey;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const action = String(body?.action || '').trim();

    if (action === 'get') {
      const ownerKey = String(body?.owner_key || '').trim();
      const source = body?.source ? String(body.source).trim() : null;

      if (!ownerKey) {
        return new Response(JSON.stringify({ error: 'owner_key is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // PostgREST caps a single select at 1000 rows, which silently truncated
      // collections beyond 1000 tracks. Page in 1000-row batches with no cap —
      // ordered by track_id (stable key) so concurrent updates can't shift rows
      // between pages mid-pagination.
      const PAGE_SIZE = 1000;
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        let query = supabase
          .from('discogs_track_cache')
          .select('owner_key,source,track_id,release_id,track_position,artist,title,album,genre,label,year,country,cover1,cover2,cover3,cover4,youtube1,youtube2,working_status,duration,updated_at')
          .eq('owner_key', ownerKey)
          .order('track_id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);

        if (source) {
          query = query.eq('source', source);
        }

        const { data, error } = await query;
        if (error) {
          console.error('track-cache get db_error:', error.code, error.message);
          return new Response(JSON.stringify({ error: 'db_error', code: error.code }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        rows.push(...(data || []));
        if (!data || data.length < PAGE_SIZE) break;
      }

      return new Response(JSON.stringify({ rows }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'upsert') {
      const items = (body?.items || []) as TrackCacheItem[];
      if (!Array.isArray(items) || items.length === 0) {
        return new Response(JSON.stringify({ error: 'items are required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const rows = items.map((item) => ({
        owner_key: String(item.owner_key || '').trim(),
        source: item.source,
        track_id: String(item.track_id || '').trim(),
        release_id: Number.isFinite(Number(item.release_id)) ? Number(item.release_id) : null,
        track_position: item.track_position ?? null,
        artist: String(item.artist || '').trim(),
        title: String(item.title || '').trim(),
        album: item.album ?? null,
        genre: item.genre ?? null,
        label: item.label ?? null,
        year: Number.isFinite(Number(item.year)) ? Number(item.year) : null,
        country: item.country ?? null,
        cover1: item.cover1 ?? null,
        cover2: item.cover2 ?? null,
        cover3: item.cover3 ?? null,
        cover4: item.cover4 ?? null,
        youtube1: item.youtube1 ?? null,
        youtube2: item.youtube2 ?? null,
        working_status: item.working_status || 'pending',
        duration: Number.isFinite(Number(item.duration)) && Number(item.duration) > 0 ? Number(item.duration) : null,
        updated_at: new Date().toISOString(),
      }));

      if (rows.some((r) => !r.owner_key || !r.track_id || !r.artist || !r.title || !r.source)) {
        return new Response(JSON.stringify({ error: 'invalid_items' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const ownerKeys = [...new Set(rows.map((r) => r.owner_key))];
      if (ownerKeys.length !== 1 || !(await isAuthorizedOwner(ownerKeys[0], body?.session))) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Postgres rejects an ON CONFLICT batch that touches the same key twice
      // ("cannot affect row a second time"), e.g. a collector owning two copies
      // of a release. De-duplicate by track_id: last occurrence wins, order of
      // first appearance is kept. (All rows share one owner_key, checked above.)
      const byTrackId = new Map<string, (typeof rows)[number]>();
      for (const r of rows) byTrackId.set(r.track_id, r);
      const dedupedRows = [...byTrackId.values()];

      const { error } = await supabase
        .from('discogs_track_cache')
        .upsert(dedupedRows, { onConflict: 'owner_key,track_id' });

      if (error) {
        console.error('track-cache upsert db_error:', error.code, error.message);
        return new Response(JSON.stringify({ error: 'db_error', code: error.code }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true, count: dedupedRows.length }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete') {
      const ownerKey = String(body?.owner_key || '').trim();
      if (!ownerKey) {
        return new Response(JSON.stringify({ error: 'owner_key is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!(await isAuthorizedOwner(ownerKey, body?.session))) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error } = await supabase
        .from('discogs_track_cache')
        .delete()
        .eq('owner_key', ownerKey);

      if (error) {
        console.error('track-cache delete db_error:', error.code, error.message);
        return new Response(JSON.stringify({ error: 'db_error', code: error.code }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'invalid_action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('track-cache error:', error);
    return new Response(JSON.stringify({ error: 'server_error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
