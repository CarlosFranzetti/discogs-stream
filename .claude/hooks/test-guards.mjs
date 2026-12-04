#!/usr/bin/env node
// Self-test for the guard hooks: `node .claude/hooks/test-guards.mjs`.
// Cases live in arrays here (not on a command line) so running the test does
// not itself trip the Bash guard.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const run = (script, toolInput) =>
  spawnSync('node', [join(here, script)], {
    input: JSON.stringify({ tool_input: toolInput }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  }).status;

const DEPLOY = ['supabase', 'functions', 'deploy'].join(' ');
const bash = [
  [2, DEPLOY],
  [2, `npx ${DEPLOY} --project-ref abc`],
  [2, `SUPABASE_ACCESS_TOKEN=x ${DEPLOY} --yes`],
  [2, `npm test && ${DEPLOY}`],
  [0, `${DEPLOY} youtube-search`],
  [0, `${DEPLOY} "$fn" --remote="$SUPABASE_PROJECT_REF" --yes`],
  [2, 'vercel --prod --yes'],
  [2, 'npx vercel deploy --prod'],
  [0, 'vercel list'],
  [0, 'echo "vercel --prod is blocked"'],
  [0, `git commit -m "block ${DEPLOY} and vercel --prod"`],
  [0, `grep -rn "${DEPLOY}" .`],
  [0, 'npm run build'],
];
const files = [
  [2, 'package-lock.json'], [2, 'bun.lockb'], [2, '.env'], [2, '.env.local'],
  [2, 'supabase/functions/x/.env'], [0, '.env.example'], [0, 'src/App.tsx'],
  [0, 'src/components/ui/dialog.tsx'],
];

let failed = 0;
const check = (label, want, got) => {
  if (want !== got) failed++;
  console.log(`${want === got ? 'ok  ' : 'FAIL'} ${want === 2 ? 'block' : 'allow'}  ${label}`);
};
for (const [want, command] of bash) check(command, want, run('guard-bash.mjs', { command }));
for (const [want, file] of files) check(file, want, run('guard-files.mjs', { file_path: join(root, file) }));
console.log(failed ? `${failed} FAILED` : 'all guard cases pass');
process.exit(failed ? 1 : 0);
