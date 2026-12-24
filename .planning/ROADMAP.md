# Discogs Stream release plan

Estimates start December 22, 2026. Move dates if validation takes longer. [Backlog](../FUTURE.md) holds feature details and optional ideas. [Memory](../memorystate.md) records verified state.

| Target | Work | Exit evidence |
| --- | --- | --- |
| Dec 22 | R1. Reconcile docs, branch triggers and release checks. Fix mobile H1 and H2. | Indexed docs, reviewed diff, CI results and separate preview and production IDs |
| Dec 23 | R2. Check small screens, touch cancellation, keyboard, playlist ordering and demo reload. Reconcile M2 to M8 with source and tests. | Reproduction steps, automated regression tests and real-device gaps listed separately |
| Dec 24 | R3. Review sync recovery, cache isolation, callback configuration, migration status and dependency advisories. | Test results, fixes and explicit owner actions for credentials or database changes |
| Dec 25 to 27 | R4. Compare playback options against provider rules, measure return-to-play and evaluate deck controls and accessibility. | Dated research notes, source links and a tested fix for confirmed regressions |
| Dec 28 | R5. Repeat release checks and verify both deployments, including deep links. | Commit IDs, CI, device matrix, rollback target and remaining decisions recorded in history |

Complete this recovery milestone when each exit has evidence. Keep unverified items open. The ideas list requires separate prioritization. The [May plan](../docs/archive/2026-05-roadmap.md) explains earlier phases.

## Desktop priority, December 22

In Decks at 1024px or wider, open two local audio files with File or drag each onto a deck. Test independent play, cue, crossfade, master and channel levels. Move each pitch slider from -8% to +8% in 0.1% steps. Zero restores normal speed. Nudge with minus or plus (20 ms per local tap, repeat on hold). Tab to each timeline and test arrows (1 second), Page Up/Down (10 seconds), Home and End. Verify no interruption on failed replacement or when hiding the workspace. Check Mac Safari and Chrome with audible output. Check YouTube fallback separately, with pitch visibly unavailable and seek nudges retained.

### Mixer acceptance

With local tracks on A and B, check both volume faders and each High, Mid and Low control. Double-click one band for zero or use Flat to reset a channel. Check stereo first. For an L/R breakout, connect left to master and right to headphone monitoring. Lower B to zero, enable Split Cue, select Cue B and start B. Verify only A reaches the master, then adjust Phones with the master muted. Keep physical cable and Mac listening results separate from Chrome checks.
