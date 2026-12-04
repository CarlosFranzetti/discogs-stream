---
name: wrap-up
description: Close out a piece of work — verify, update the project documents by their own rules, commit and push. Use at the end of a session or when asked to "write memory", "update the docs" or "save state".
---

# Wrap up

## 1. Verify before writing anything down

Run and record the real numbers: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. A document may only say "passing" for what was run in this session. For UI changes, use the `browser-check` skill and note what could not be checked (audio never plays from the cloud sandbox; no real iPhone or Safari).

## 2. Collect the facts

- `git log --oneline origin/master..HEAD` and `git status --short`.
- What is live: the `prod-check` skill, sections 1 and 2.
- What was verified, by what means, and what was NOT.
- Decisions the owner made, in their words, and decisions still waiting on them.

## 3. Update the documents

Hand the fact sheet to the `docs-keeper` agent (mid-tier model), or do it yourself following the same rules:
- `memorystate.md`: current state only, in place, under about 90 lines; three session summaries, newest first.
- `FUTURE.md`: tick or add Roadmap items; nothing forward-looking lives anywhere else.
- `docs/HISTORY.md`: one new dated entry at the top of the Log; old entries are never edited.
- `CLAUDE.md` / `.claude/rules/`: only what the work made wrong or incomplete.
- `docs/research/INDEX.md`: a row for each new research file.

## 4. Commit and push

- Develop on the session's designated branch. Never push to `master` and never open a pull request unless the owner asked in this conversation: `master` deploys to production.
- No secrets, no `.env`, no AI model names in commits or files.
- After pushing, say plainly in the reply what is on the branch but not live.
