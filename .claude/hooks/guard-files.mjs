#!/usr/bin/env node
// PreToolUse guard for Edit and Write. Blocks hand-edits to files that must
// only change through a tool, or that must never be committed.
//   exit 0 = allow, exit 2 = block (stderr is shown to the agent as the reason).
import { readFileSync } from 'node:fs';
import { basename, relative } from 'node:path';

let filePath = '';
let cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  filePath = String(input?.tool_input?.file_path ?? '');
  cwd = process.env.CLAUDE_PROJECT_DIR || input?.cwd || cwd;
} catch {
  process.exit(0);
}
if (!filePath) process.exit(0);

const rel = relative(cwd, filePath).split('\\').join('/');
const name = basename(rel);
const block = (reason) => {
  process.stderr.write(`Blocked by .claude/hooks/guard-files.mjs (${rel}): ${reason}\n`);
  process.exit(2);
};

if (name === 'package-lock.json' || name === 'bun.lockb') {
  block('lockfiles change through `npm install` / `npm ci`, never by hand.');
}
// .env, .env.local, .env.production … but not the documented example file.
if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') {
  block(
    '.env files are git-ignored and can hold secrets. For a local dev server use ' +
    '`.claude/skills/browser-check/ensure-env.sh`, which writes the two public client values.',
  );
}
process.exit(0);
