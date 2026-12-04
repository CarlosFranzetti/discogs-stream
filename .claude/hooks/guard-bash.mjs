#!/usr/bin/env node
// PreToolUse guard for the Bash tool. Blocks two commands that have bitten
// (or would bite) this project; everything else passes untouched.
//   exit 0 = allow, exit 2 = block (stderr is shown to the agent as the reason).
import { readFileSync } from 'node:fs';

let command = '';
try {
  command = String(JSON.parse(readFileSync(0, 'utf8'))?.tool_input?.command ?? '');
} catch {
  process.exit(0); // unreadable input: never get in the way
}

const block = (reason) => {
  process.stderr.write(`Blocked by .claude/hooks/guard-bash.mjs: ${reason}\n`);
  process.exit(2);
};

// Split into simple commands so `a && b` is checked piece by piece.
// The command word must be the tool itself (optionally behind env vars or
// npx), so a commit message or an echo that merely mentions it is not blocked.
const LEAD = String.raw`^\s*(?:\w+=\S+\s+)*(?:sudo\s+)?(?:(?:npx|bunx)\s+(?:--yes\s+|-y\s+)?|pnpm\s+dlx\s+)?`;
const SUPABASE_DEPLOY = new RegExp(LEAD + String.raw`supabase\s+functions\s+deploy\b(.*)$`, 's');
const VERCEL_PROD = new RegExp(LEAD + String.raw`vercel\b.*\s--prod\b`, 's');

for (const part of command.split(/&&|\|\||[;|\n]/)) {
  const deploy = SUPABASE_DEPLOY.exec(part);
  if (deploy) {
    const args = deploy[1]
      .replace(/--[\w-]+=("[^"]*"|'[^']*'|\S+)/g, ' ')                       // --flag=value
      .replace(/--(project-ref|import-map|remote|workdir)\s+\S+/g, ' ')      // --flag value
      .split(/\s+/)
      .filter((t) => t && !t.startsWith('-'));
    if (args.length === 0) {
      block(
        'a bare `supabase functions deploy` deploys EVERY function and resets verify_jwt on ' +
        'invidious-audio and yt-dlp-audio. Name the function (`supabase functions deploy <name>`), ' +
        'or let .github/workflows/deploy-edge-functions.yml do it on merge to master.',
      );
    }
  }
  if (VERCEL_PROD.test(part)) {
    block(
      'production deploys go through a merge to master (Vercel deploys it automatically), ' +
      'and only when Carlos has said to merge. Do not deploy to production from the CLI.',
    );
  }
}
process.exit(0);
