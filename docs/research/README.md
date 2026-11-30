# Research ledger

Everything that was looked up for this project lives here, so nobody (person or agent) has to look it up twice.

**Before researching anything, read `INDEX.md` in this folder.** If the question is already answered and the entry is not past its "check again" date, use the entry. If you do research, add a file and a line in `INDEX.md` in the same session.

## Layout

- `INDEX.md` — one row per question that has been researched: the short answer, the file, the date, and when the answer should be re-checked (facts about third-party services rot).
- `<yyyy-mm-dd>/<topic>.md` — one file per research task, in the format below.
- `filters.md`, `playlist-editors.md`, `decks.md` — older write-ups from 2026-11-21, kept as they were.

## Format of a research file

```
# <Question, phrased as a question>

- Date: yyyy-mm-dd
- Scope: what was and was not looked at
- Check again by: yyyy-mm-dd (or "stable")

## Short answer
Three to six plain sentences. Lead with the conclusion.

## Lookup log
Every lookup, in the order it was made, including the dead ends.
| # | Looked up (search query, URL, file path or command) | Source | What it said | Confidence |
Confidence is one of: verified (read the primary source or measured it), reported (a secondary source says so), unverified (could not confirm).

## Findings
Numbered facts, each citing lookup-log rows like [3]. Quote exact numbers, limits and wording where they matter.

## Options
Each option: what it is, what it costs (money, complexity, risk), what it needs.

## Recommendation
One recommendation and the reason. Say what would change it.

## Not verified / open questions
What could not be confirmed and how to confirm it.
```

## Rules

- Record the lookup when you make it, not from memory afterwards. A dead end is still a row.
- Never put the project name, repository, usernames or email addresses into a search query or a request to an outside service.
- Mark anything not read from a primary source or measured as "reported" or "unverified".
- No secrets, tokens or keys in these files.
