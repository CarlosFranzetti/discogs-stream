#!/usr/bin/env bash
# Writes .env (git-ignored) with the two PUBLIC client values the dev server
# needs, read from the live site's own JavaScript bundle. Nothing secret: both
# values ship to every visitor's browser. Does nothing if .env already exists.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
site="${SITE_URL:-https://discogs-stream.vercel.app}"
[ -f "$root/.env" ] && { echo ".env already present"; exit 0; }

html="$(curl -fsS -m 20 "$site/")" || { echo "cannot reach $site" >&2; exit 1; }
bundle=""
for asset in $(printf '%s' "$html" | grep -o '/assets/[A-Za-z0-9_.-]*\.js' | sort -u); do
  bundle+="$(curl -fsS -m 30 "$site$asset")"$'\n'
done
url="$(printf '%s' "$bundle" | grep -oE 'https://[a-z0-9]{20}\.supabase\.co' | head -1)"
key="$(printf '%s' "$bundle" | grep -oE 'sb_publishable_[A-Za-z0-9_-]+|eyJhbGciOi[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+' | head -1)"
if [ -z "$url" ] || [ -z "$key" ]; then
  echo "could not find the public client values in the live bundle" >&2
  echo "fallback: a placeholder .env lets the UI run with no backend:" >&2
  echo "  printf 'VITE_SUPABASE_URL=https://placeholder.supabase.co\nVITE_SUPABASE_PUBLISHABLE_KEY=placeholder\n' > .env" >&2
  exit 1
fi
printf 'VITE_SUPABASE_URL=%s\nVITE_SUPABASE_PUBLISHABLE_KEY=%s\n' "$url" "$key" > "$root/.env"
echo ".env written (public client values from $site)"
