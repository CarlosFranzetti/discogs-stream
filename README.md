# Discogs Stream

[Documentation](docs/README.md) · [Release plan](.planning/ROADMAP.md) · [Current state](memorystate.md) · [Technical requirements](TRD.md)

> 🎧 **Your entire vinyl collection, right in your pocket.** 🔥

Dig through your existing records, browse your wantlist, and discover what you already own - anytime, anywhere. Turn your Discogs collection into a fully streamable music library! 📀✨

---

## ✨ Features

🎸 **Browse Your Collection** - Explore all the vinyl records you already own from Discogs
📊 **CSV Import** - Load your collection and wantlist directly from CSV exports - no login required
🔍 **Background Scraping** - Automatically finds YouTube audio and high-quality cover art for every track in the background
💾 **Smart Persistence** - Saves all resolved metadata to the cloud database, so your collection loads instantly next time
🎨 **Themes** - Choose from multiple themes (Default Dark, Midnight, Neon Orange, Cyberpunk) to match your vibe
🔀 **Smart Shuffle** - Toggle between shuffled and sequential (artist → album → track order) playback
🔎 **Playlist Search & Filters** - Live search across title, artist, album, label and year, plus genre / label / decade / country chips and runtime totals; the queue is virtualized so large collections stay smooth
📚 **User Playlists** - Build named playlists from your library (stored on your device, by track id)
🎛️ **Demo Crate** - No collection yet? Try 25 electro and techno records, no login needed (`/?demo`)
🔗 **Link Page** - `/links` is a link-in-bio landing page that points to the app and the demo crate
💲 **Wantlist Price Badges** - Lowest marketplace price on wantlist rows
🔊 **Dual Playback Engine** - The YouTube player starts instantly; a direct audio engine takes over when a stream resolves (lock-screen controls, ±8% pitch fader)
🧩 **Chrome Extension** - Side panel with crates, carts, pitch and marketplace data (`npm run build:extension`)
📱 **Mobile First** - Designed for on-the-go access with a smooth, app-like experience that fits any screen
🎵 **YouTube Playback** - Privacy-friendly youtube-nocookie player with background verification
❤️ **Like/Dislike Tracks** - Curate your listening experience with track preferences
🛡️ **Failsafe Search Chain** - yt-dlp → YouTube scrape → Invidious → Piped → YouTube API (last), duration-aware, keeps resolving tracks even when quotas run out
🔁 **Auto-Retry Unavailable Tracks** - Dimmed tracks retry in the background; tap once to queue the retry, tap again when resolved to play

---

## 🚀 Getting Started

### Prerequisites
- Node.js & npm installed
- A Discogs account (optional, for OAuth via Settings)
- Supabase project (for backend services)

### Installation

```bash
# Clone the repo
git clone https://github.com/CarlosFranzetti/discogs-stream.git
cd discogs-stream

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Add your VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY

# Start the development server
npm run dev
```

🎉 Open [http://localhost:8080](http://localhost:8080) and start streaming!

---

## 🛠️ Development Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | 🔥 Start development server (localhost:8080) |
| `npm run build` | 📦 Build for production |
| `npm run build:dev` | 🐛 Build for development mode |
| `npm run lint` | 🧹 Run linter |
| `npm test` | ✅ Run all tests |
| `npm run preview` | 👀 Preview production build |

---

## 📂 Project Structure

```
src/
├── components/          # 🧩 React components
│   ├── ui/             # 🎨 shadcn-ui components
│   └── MobilePlayer.tsx # 📱 The player (mobile-first, all screens)
├── hooks/              # 🎣 Custom React hooks
├── pages/              # 📄 Route components
├── services/           # 🔄 Discogs diff-sync engine
├── lib/                # 🔧 Utilities (CSV parser, Discogs/YouTube helpers)
├── types/              # 📝 TypeScript types
└── integrations/       # 🔌 Supabase client
```

---

## 🎯 Key Technologies

- ⚡ **Vite** - Lightning-fast build tool
- ⚛️ **React 18** - UI framework
- 🎨 **Tailwind CSS + shadcn/ui** - Beautiful, accessible components
- 🗄️ **Supabase** - Backend, edge functions & persistent cloud cache
- 🎵 **YouTube IFrame API** - Audio playback
- 📀 **Discogs API** - Collection & release data
- 🔧 **yt-dlp + Invidious** - Quota-free track resolution (server-side edge functions)

---

## 📚 Documentation

| File | Purpose |
|------|---------|
| `PRD.md` | Product requirements (what the app does today) |
| `CLAUDE.md` | Architecture and conventions for contributors and coding agents |
| `memorystate.md` | Current state, deployment facts, open items, last three sessions |
| `FUTURE.md` | Backlog, pending decisions, Decks mode spec, roadmap, ideas |
| `docs/HISTORY.md` | Append-only engineering log |
| `docs/CODEBASE-FUNCTIONS.md` | Function-level reference for `src/` |
| `TDD.md` | Original technical design (partly historical) |
| `LOOPY.md` | Loop playbook for recurring engineering passes |
| `SECURITY.md` | Security policy |

---

## 🌟 Recent Updates (Jul 2026)

🧹 **Dead Code Sweep** - Removed the unreachable legacy desktop player and 12 orphaned components/hooks; the app is now a single, tight mobile-first player
📝 **Docs Sync** - CLAUDE.md, README, and the function reference now match the actual codebase; new `memorystate.md` engineering log + `LOOPY.md` loop playbook
🎨 **Theme Fixes** - Theme switching no longer leaves stuck classes; legacy theme names migrate automatically
🔊 **Audio Tightness** - Fixed audio bleed across track changes; softened auto-skip; faster CSV track expansion

---

## 🌟 Earlier Updates (Feb 2026)

🛡️ **Failsafe Audio Chain** - YouTube searches now always run through yt-dlp → Invidious → YouTube API, even after quota is exceeded. No more dead silence!
💾 **Cloud Persistence on Import** - CSV imports now write resolved YouTube IDs and cover art straight to the database. Reopen the app and everything is there instantly
🔀 **Sequential Shuffle** - Shuffle OFF now sorts your playlist by artist → album → track position. Toggle ON to randomize, toggle back OFF to restore the ordered view
🔎 **Playlist Search** - New search bar at the top of the playlist panel lets you filter your queue live by title or artist
🔁 **Smart Dimmed Tracks** - Tracks without a stream are dimmed (not removed). First tap triggers a silent background retry; second tap plays if it resolved. Background verifier also retries `non_working` tracks automatically over time
📱 **Cleaner Title Screen** - The "Connect via CSV files below or sign in" card is gone. Just upload your CSV and hit Start Listening
🎯 **Track Sync on Start** - If audio is already preloading when you tap Start Listening, the displayed track now correctly matches what's actually playing
⚙️ **Discogs OAuth in Settings** - Discogs account connection moved to the Settings panel (gear icon) with a clear experimental warning

---

## 📜 License

This project is open source and available under the MIT License.

---

## 💖 Built With Love

*For vinyl lovers, by vinyl lovers.* 📀✨

**Happy Streaming!** 🎧🔥
