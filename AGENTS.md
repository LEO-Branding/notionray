# AGENTS.md — NotionRay

NotionRay is a Notion-style notes app (Vite + React 18 + TypeScript). User data is a Y.Doc/CRDT stored in IndexedDB, with optional multi-device sync and public sharing through the Node server in `server/`. Node 22, npm.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run verify "--" --base origin/main` | 11-sensor gate; writes `verification-report.json` + `.md` |
| `npm test` | Whole test suite (6 vitest projects). Needs `npm ci --prefix server` and `npm ci --prefix mcp` once beforehand. **Do not run it in a worktree whose `node_modules` is a junction** to the main checkout (it wipes the main checkout's `node_modules`); run it in the main checkout |
| `npm run typecheck` | `tsc -b` — covers app/node/harness/scripts, does NOT cover `server/` or `mcp/` (`npm run typecheck --prefix server` / `--prefix mcp`; CI runs both) |
| `npm run build` | `tsc -b && vite build` + generates `dist/version.json` |
| `npm run lint` | oxlint |
| `npm run dev` | Vite — needs Postgres and `server/` running alongside, otherwise every `/p/` page is dead in dev |

**The quotes around `--` are mandatory**: PowerShell 7 strips a bare `--`, so the CLI never sees `--base`, the diff is empty and the gate **passes falsely without any error**. The quoted form works in both PowerShell and Git Bash.

## Finishing a code task

1. **Commit first**, then run `npm run verify "--" --base origin/main` — verify only looks at commits, so with uncommitted edits the three diff-based sensors pass falsely. Attach the sensor table (the generated `.md` file) to the task's final report.
2. Exit `0` → you may finish. Exit `1` → fix until green; **the only exception**: it fails solely because the change touches protected paths and the PR does not carry the `harness-approved` label yet — you may finish but MUST say so explicitly in the report. On a PR, the label gate is the `approval` check (`approval.yml`, separate from `verify.yml` per harness-spec §7); `main` must require BOTH `verify` and `approval`, otherwise the gate is only advisory. Exit `2` → wrong invocation; fix the command, not the code.
3. No leftover TODO or temporary `console.log` in the diff.

## Level 4 — Behaviour (harness-spec §9)

- Behaviour scenarios: `docs/agent/review-scenarios.md` — each `id` (`S02`, …) has exactly one file
  `e2e/<id>.spec.ts`; the test `tools/harness/src/review-scenarios.test.ts` asserts the two id sets are equal.
- Seed: `node server/dist/seed.js` (`server/src/seed/`) — idempotent, synthetic data, run while the
  server is STOPPED; it refuses when the database has no `harness_seed` table and `HARNESS_SEED_ALLOW=1` is not set.
- The `e2e` sensor (`tools/harness/src/sensors/e2e.ts`): `skipped` only when `E2E_BASE_URL` is missing (local
  verify) and `E2E_REQUIRED=1` is not set; with a stack, 0 scenarios run, one scenario skipped, or
  Playwright exiting non-zero → `fail`. CI (`verify.yml`) builds the stack, seeds it, sets `E2E_REQUIRED=1`, then runs.


## Conventions for every task

- TDD: write the failing test first, implement after; never skip a test silently.
- Conventional commits, scoped by area: `feat(formula):`, `fix(ui):`, `feat(server):`, `docs(spec):`.
- Never commit a secret, and no secret may enter the build: every `VITE_*` variable is inlined into the public bundle.


## Details — read when needed

- [Architecture](docs/architecture.md) — read before touching state/collab, `server/`, the public `/p/` pages, the bundle, or adding a BlockNote block type.
- [Agent API](docs/agent-api.md) — read when creating/reading/editing pages from an AI agent over HTTP/MCP.
- [Plugins](docs/plugins.md) — read when adding or changing a login plugin.
- [Dubbing worker](docs/dubbing-worker.md) — read when working on the optional dubbing feature or its external worker.
- [Mobile app](docs/mobile.md) — read before touching `mobile/` or `src/mobile/`.
- [Contributing](CONTRIBUTING.md) — read before opening a pull request.
- [Design docs](docs/design/README.md) — read before changing an area that has a design doc; add one for larger changes.
- [Behaviour scenarios](docs/agent/review-scenarios.md) — read when adding or changing an end-to-end scenario.

