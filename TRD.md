# Technical requirements

Use [product requirements](PRD.md) for user outcomes and [release sequence](.planning/ROADMAP.md) for priorities. The April TDD is historical.

| Boundary | Contract | How to check |
| --- | --- | --- |
| CSV and demo | Keep collection and wantlist separate. Demo data stays session-only. Preserve quoted fields and show import errors. | Run parser, CSV collection and export tests. Reload a demo and check saved data is unchanged. |
| Connected library | Keep sync scoped to the active owner. Preserve local metadata on incremental updates and leave a failed sync resumable. | Run discogsSync tests. In preview interrupt a sync and reconnect with a test account. |
| Playback | Keep the current track through late resolver results. Provide a manual play control if autoplay fails. | Run player, verifier and seek tests, then check real audio on iOS and desktop. |
| Mobile | Keep Settings close reachable, scroll long content and retain access to transport at 320 x 568 and 568 x 320. | Change orientation with Settings open and scroll both views to the last control. |
| Security | Keep privileged keys server-side, require exact callback origins and enforce named function deployments. | Review auth, storage scope and deployment diffs. Verify migration status with the owner. |

## Release procedure

Use Node from .nvmrc and npm ci. Run node scripts/check-project.mjs, npm test, npm run lint, npm run typecheck and npm run build. Review npm audit --omit=dev separately. Inspect changes to permissions, auth and data handling before release.

Deploy the branch as a Vercel preview. Verify the commit, build result and routes /, /?demo, /links and /library. Record access limits separately. Merge the reviewed change into main and verify a separate production deployment for that revision. Check the public domain. If a regression appears, restore the previous known good deployment and revert the offending change through a PR. A frontend rollback cannot undo database changes.
