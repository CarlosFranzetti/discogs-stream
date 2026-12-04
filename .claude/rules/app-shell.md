---
paths:
  - "vercel.json"
  - "index.html"
  - "src/index.css"
  - "src/hooks/useTheme.ts"
  - "src/hooks/useSettings.ts"
  - "src/components/SettingsDialog.tsx"
  - "public/**"
---

# App shell: headers, themes, static pages

Loaded when working on `vercel.json`, the HTML shell, global CSS, themes or Settings.

**Content Security Policy**: Strict CSP in `vercel.json` allows YouTube/Bandcamp embeds while blocking other iframes. Media sources are explicitly whitelisted; `font-src` allows `fonts.gstatic.com` (Space Grotesk/Playfair) and `media-src 'self' https:` allows direct audio streams — without these, production silently blocks fonts and direct streams. `.vercelignore` uses `/supabase` (with leading slash) to exclude only the root supabase edge functions directory — not `src/integrations/supabase/`.

**Theme Classes** (`useTheme`): `ALL_THEME_CLASSES` must include every theme class the app has ever applied to `<html>` — classes are cleared before reapplying, and any class missing from the list gets stuck when switching away (this was a real bug). Legacy stored theme names (`theme-vintage`, `theme-neon-yellow`) are migrated on read.

**Desktop width**: `src/index.css` caps `#root` at 480px from 768px up and lifts the cap with `#root:has([data-desktop-workspace])`. Every other screen (title screen, Settings) is deliberately phone-width.

**Static pages**: `/links` is not a React route; `vercel.json` rewrites it to `public/links.html`. Vercel serves real files before rewrites.
