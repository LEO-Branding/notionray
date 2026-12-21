# Contributing to NotionRay

English | [Tiếng Việt](CONTRIBUTING.vi.md)

Thanks for helping. This page covers setup, the commands you will use, and the rules a change has to meet before it merges. For the architecture, read [docs/architecture.md](docs/architecture.md); for the licence terms, see [README.md](README.md).

## Setup

Requirements: Node 22 and npm.

```bash
npm ci
npm ci --prefix server
npm ci --prefix mcp
```

The last two are required: the `server` and `mcp` test projects import packages that only exist in those folders, so a missing install turns the whole `npm test` red.

## Commands

| Command | What it does |
| --- | --- |
| `npm run verify "--" --base origin/main` | The full gate: all sensors, writes `verification-report.json` and a `.md` summary |
| `npm test` | Every vitest project (`app`, `dist`, `harness`, `server`, `mcp`, `nhap`) |
| `npm run typecheck` | `tsc -b` for the app, node, harness and scripts. It does **not** cover `server/` or `mcp/` |
| `npm run typecheck --prefix server` | Typecheck of the server (CI runs it) |
| `npm run typecheck --prefix mcp` | Typecheck of the MCP package (CI runs it) |
| `npm run build` | `tsc -b && vite build`, then writes `dist/version.json` |
| `npm run lint` | oxlint |
| `npm run dev` | Vite dev server. Public pages (`/p/`) need the sync server running next to it, otherwise they fail in dev |
| `npm run e2e "--" --project desktop --project mobile` | Playwright specs against a running dev stack |

To run one test file or one project, run from the repo root:

```bash
npx vitest run src/utils/pageTree.test.ts
npx vitest run --project server server/src/agentApi.test.ts
```

Do not run vitest with `server/` as the working directory: collection fails, the terminal prints FAIL, yet the exit code can still be 0. Always check that the summary says `Tests N passed` with N above 0.

## The verify gate

Run it when your change is done:

```bash
npm run verify "--" --base origin/main
```

- **Keep the quotes around `--`.** PowerShell 7 swallows a bare `--`, so the CLI never sees `--base`, compares nothing, and reports a pass with no error. The quoted form works in PowerShell and in Bash.
- **Commit first.** Verify looks at commits only. Uncommitted edits make the three diff-based sensors (secret scan, protected paths, migration check) pass falsely.
- **Exit codes:** `0` means every sensor passed or was legitimately skipped. `1` means a sensor failed: fix it. `2` means the command was called wrongly: fix the command, not the code.
- A sensor may skip only for a stated reason, for example the `e2e` sensor skips locally when `E2E_BASE_URL` is not set. CI sets `E2E_REQUIRED=1`, and then a missing stack, zero scenarios, a skipped scenario or a non-zero Playwright exit all fail.

### Protected paths

Some paths change the rules the gate itself relies on: CI workflows, the harness, build tooling, `package.json`, the lockfiles, `tsconfig*.json`, the persistence layer and others. The authoritative list is [tools/harness/rules/protected-paths.json](tools/harness/rules/protected-paths.json). A pull request that touches one makes the `approval` check fail until a maintainer adds the `harness-approved` label. Contributors do not add that label themselves; mention in the PR description which protected paths you touched and why.

## Tests

- Write the test first and watch it fail, then implement. Do not skip tests silently.
- Behaviour scenarios live in [docs/agent/review-scenarios.md](docs/agent/review-scenarios.md). Each `id` (`S02`, ...) has exactly one `e2e/<id>.spec.ts`, and a test checks that the two sets match.
- Server tests that touch PostgreSQL (for example `db.test.ts`) skip themselves unless `DATABASE_URL_TEST` is set. A green run does not prove they ran; CI provides a `postgres:16` service.
- A fixture that looks like a secret must be built by concatenating strings, otherwise the `secret-scan` sensor flags the fixture itself.
- A few guard tests at the top of `src/` read CSS and bundle files directly (design tokens kept in sync, bundle size ceilings, removed code staying removed). They can go red far from the file you edited; read their message before changing them.

## Conventions

- **Commits:** conventional commits with a scope per area, for example `feat(server):`, `fix(ui):`, `feat(formula):`, `docs(spec):`.
- **UI text:** put every string shown to users into the catalogs `src/i18n/en/*` and `src/i18n/vi/*`. The `chuoiCung` test counts hard-coded Vietnamese strings per file and only lets that number go down.
- **Plugins:** the core never imports a plugin. The `core-only` CI job deletes the private plugins and then typechecks, builds and tests the core. See [docs/plugins.md](docs/plugins.md).
- **Comments:** explain *why* (a constraint, a workaround, a business rule), not what the code does. Describe current behaviour, never history.
- **Language of the code:** identifiers and comments are mostly Vietnamese. Follow the style of the surrounding code; write new user-facing text in both catalogs.
- **Scope:** reuse existing systems and make the smallest compatible change. Do not change business logic silently, and do not duplicate an implementation that already exists.
- **No leftovers:** no stray `TODO` or temporary `console.log` in the diff.
- **Website:** a change to the README tagline, "Why", "Features", "How it compares" or "Roadmap" sections updates `site/src/` (both languages) in the same pull request. See [site/README.md](site/README.md).

## Secrets

Never commit a secret. Every `VITE_*` variable is inlined into the public client bundle, so none of them may hold a secret.

To report a vulnerability, follow [SECURITY.md](SECURITY.md) and do not open a public issue.
