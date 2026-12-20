import { readdirSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { Behaviour, Scenario, Sensor, SensorContext, SensorOutcome } from "../types.js";

/** Subset of Playwright's JSON reporter that the parser reads. */
interface PwResult { status?: string; duration?: number; error?: { message?: string }; attachments?: { name?: string; path?: string }[] }
/** `status` is Playwright's verdict against `expectedStatus` (expected|unexpected|flaky|skipped). */
interface PwTest { status?: string; results?: PwResult[] }
interface PwSpec { title?: string; file?: string; tests?: PwTest[] }
interface PwSuite { file?: string; specs?: PwSpec[]; suites?: PwSuite[] }

export interface ParsedScenario {
  id: string;
  title: string;
  status: Scenario["status"];
  durationMs: number;
  tracePaths: string[];
  /** error.message of the last result of each failing test — the only place Playwright puts the reason. */
  loi: string[];
}

export interface E2eDeps {
  /** Copy one evidence file to `<repoRoot>/<toRel>`; returns `toRel` (the evidence string). */
  copyEvidence(repoRoot: string, from: string, toRel: string): Promise<string>;
  /**
   * Every scenario id that is supposed to run, read from `e2e/S<nn>.spec.ts`.
   * Catches a project's `testMatch` silently excluding an id (§9(a)) — the
   * per-project 0-scenarios check alone would miss "l4 ran S01..S06+S08, but
   * S07 quietly stopped matching l4-rate-limit's testMatch".
   */
  listSpecIds(repoRoot: string): string[];
}

const ID_RE = /^(S\d{2,})\.spec\.ts$/;
export const EVIDENCE_DIR = "e2e-artifacts";
const SEED_VERSION_MISSING = "(thiếu E2E_SEED_VERSION)";
const behaviourRong = (seedVersion: string | undefined): Behaviour => ({ seedVersion: seedVersion || SEED_VERSION_MISSING, scenarios: [] });
// Two invocations on purpose: S07 (l4-rate-limit) burns the anonymous rate-limit
// bucket shared with /api/sso/exchange, so it runs after l4. Playwright's
// `dependencies` would SKIP the second project when the first has a failure,
// losing S07's evidence — sequential runs keep every scenario's result.
const PROJECTS = ["l4", "l4-rate-limit"] as const;
const argsCho = (project: string) => [
  "playwright", "test", "--config", "e2e/playwright.config.ts", "--project", project, "--reporter=json",
];

function* duyetSpecs(suites: PwSuite[]): Generator<PwSpec> {
  for (const s of suites) {
    for (const sp of s.specs ?? []) yield sp;
    if (s.suites) yield* duyetSpecs(s.suites);
  }
}

function trangThai(t: PwTest, r: PwResult | undefined): Scenario["status"] {
  // test.fail() that unexpectedly passed: results say "passed", Playwright says unexpected and exits 1.
  if (t.status === "unexpected") return "fail";
  if (r === undefined) return "skipped";
  if (r.status === "passed") return "pass";
  if (r.status === "skipped") return "skipped";
  // failed | timedOut | interrupted | anything unknown
  return "fail";
}

/**
 * Playwright JSON → one scenario per `S<nn>.spec.ts` file. The file basename is
 * the scenario id (contract §2: id is the only bridge to review-scenarios.md).
 * Several tests in one file aggregate: any fail → fail; all skipped → skipped;
 * durations sum; title = first spec's title. A retried test keeps its LAST result.
 */
export function parsePlaywrightJson(json: unknown): ParsedScenario[] {
  const root = json as { suites?: unknown };
  if (root === null || typeof root !== "object" || !Array.isArray(root.suites)) {
    throw new Error("Playwright JSON: missing `suites` array");
  }
  const theoId = new Map<string, ParsedScenario>();
  const fileTheoId = new Map<string, string>();
  for (const sp of duyetSpecs(root.suites as PwSuite[])) {
    const m = ID_RE.exec(path.basename(sp.file ?? ""));
    if (m === null) continue;
    const id = m[1];
    const file = sp.file ?? "";
    const fileDaThay = fileTheoId.get(id);
    if (fileDaThay !== undefined && fileDaThay !== file) {
      throw new Error(`hai file khác nhau cùng basename cho id ${id}: ${fileDaThay} và ${file}`);
    }
    fileTheoId.set(id, file);
    const cur = theoId.get(id) ?? { id, title: sp.title ?? id, status: "skipped", durationMs: 0, tracePaths: [], loi: [] };
    for (const t of sp.tests ?? []) {
      const last = t.results?.[t.results.length - 1];
      const st = trangThai(t, last);
      cur.durationMs += last?.duration ?? 0;
      if (st === "fail" || (st === "pass" && cur.status !== "fail")) cur.status = st;
      if (st === "fail" && typeof last?.error?.message === "string") cur.loi.push(last.error.message);
      for (const a of last?.attachments ?? []) {
        if (a.name === "trace" && typeof a.path === "string") cur.tracePaths.push(a.path);
      }
    }
    theoId.set(id, cur);
  }
  return [...theoId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Errors Playwright reports outside any test (config, globalSetup/Teardown) — they make it exit 1 with every test green. */
export function loiToanCuc(json: unknown): string[] {
  const errors = (json as { errors?: { message?: string }[] }).errors;
  if (!Array.isArray(errors)) return [];
  return errors.map((e) => e?.message).filter((m): m is string => typeof m === "string");
}

export const defaultDeps: E2eDeps = {
  async copyEvidence(repoRoot, from, toRel) {
    const to = path.join(repoRoot, toRel);
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
    return toRel;
  },
  listSpecIds(repoRoot) {
    return readdirSync(path.join(repoRoot, "e2e"))
      .map((f) => ID_RE.exec(f)?.[1])
      .filter((x): x is string => x !== undefined)
      .sort();
  },
};

/**
 * harness-spec v1.3 §9(a). `skipped` ONLY when E2E_BASE_URL is unset (no stack —
 * verify on a dev machine) and E2E_REQUIRED is not "1". verify.yml sets
 * E2E_REQUIRED=1 so a refactor that drops the stack env becomes `fail`, not a
 * silent green (`buildReport` counts skipped as passed). With a stack, anything
 * that is not "every scenario ran and passed" is `fail`: missing seed version,
 * crashed runner, 0 scenarios, a skipped scenario, Playwright exit ≠ 0.
 */
export function e2eSensor(deps: E2eDeps = defaultDeps): Sensor {
  return {
    name: "e2e",
    category: "e2e",
    async run(ctx: SensorContext) {
      const baseUrl = process.env.E2E_BASE_URL;
      const seedVersion = process.env.E2E_SEED_VERSION;
      if (!baseUrl) {
        if (process.env.E2E_REQUIRED === "1") {
          return {
            status: "fail",
            summary: "E2E_REQUIRED=1 nhưng thiếu E2E_BASE_URL — verify.yml mất stack, không được coi là skipped",
            behaviour: behaviourRong(seedVersion),
          };
        }
        return { status: "skipped", summary: "thiếu env E2E_BASE_URL — không có stack, sensor chỉ chạy trong CI" };
      }
      if (!seedVersion) {
        return {
          status: "fail",
          summary: "có E2E_BASE_URL nhưng thiếu E2E_SEED_VERSION — stack chưa seed",
          behaviour: behaviourRong(undefined),
        };
      }
      const scenarios: Scenario[] = [];
      // Any throw below (evidence copy, readdir) must still return `behaviour`:
      // the schema requires it on every e2e pass/fail, and the generic catch in
      // run-sensor.ts cannot know that.
      try {
        return await chayKichBan(ctx, deps, baseUrl, seedVersion, scenarios);
      } catch (err) {
        const why = err instanceof Error ? (err.stack ?? err.message) : String(err);
        return { status: "fail", summary: "sensor e2e ném lỗi ngoài kịch bản (xem details)", details: why, behaviour: { seedVersion, scenarios } };
      }
    },
  };
}

/** `scenarios` is filled in place so the caller can report what was collected even when this throws. */
async function chayKichBan(ctx: SensorContext, deps: E2eDeps, baseUrl: string, seedVersion: string, scenarios: Scenario[]): Promise<SensorOutcome> {
  const lyDo: string[] = [];
  const exitLoi: string[] = [];
  let stderr = "";
  // Copy each project's evidence and accumulate its scenarios BEFORE the
  // next `runCommand` — Playwright's shared `outputDir` (e2e/playwright.config.ts)
  // is wiped by the second run, so the first run's traces must be copied out first.
  for (const project of PROJECTS) {
    const res = await ctx.runCommand("npx", argsCho(project), { timeoutMs: 20 * 60 * 1000 });
    stderr += res.stderr;
    let json: unknown;
    try {
      json = JSON.parse(res.stdout);
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      return {
        status: "fail",
        summary: `playwright (--project ${project}) không trả JSON hợp lệ (exit ${res.exitCode})`,
        details: `${why}\n--- stdout (đuôi) ---\n${res.stdout.slice(-2000)}\n--- stderr ---\n${res.stderr.slice(-2000)}`,
        behaviour: { seedVersion, scenarios },
      };
    }
    let parsed: ParsedScenario[];
    try {
      parsed = parsePlaywrightJson(json);
      if (res.exitCode !== 0) {
        exitLoi.push(`--project ${project} exit ${res.exitCode}`);
        for (const m of loiToanCuc(json)) lyDo.push(`${project}: ${m}`);
      }
    } catch (err) {
      // JSON parsed fine but does not have the shape parsePlaywrightJson expects
      // (missing `suites`, or two files sharing one S<nn> basename) — a DISTINCT
      // failure from "not JSON" above: a single shared catch would fold both into
      // the same "không trả JSON hợp lệ" summary, burying the real reason in
      // `details`.
      const why = err instanceof Error ? err.message : String(err);
      return {
        status: "fail",
        summary: `playwright (--project ${project}) trả JSON không đúng khuôn báo cáo (xem details)`,
        details: `${why}\n--- stdout (đuôi) ---\n${res.stdout.slice(-2000)}\n--- stderr ---\n${res.stderr.slice(-2000)}`,
        behaviour: { seedVersion, scenarios },
      };
    }
    // "No tests found" (testMatch drift) yields `suites: []` — not a parse
    // error, but a false green if ignored (§9(a)).
    if (parsed.length === 0) {
      return {
        status: "fail",
        summary: `--project ${project} khớp 0 kịch bản — testMatch lệch?`,
        behaviour: { seedVersion, scenarios },
      };
    }
    for (const p of parsed) {
      const evidence: string[] = [];
      for (const [i, from] of p.tracePaths.entries()) {
        const toRel = path.posix.join(EVIDENCE_DIR, p.id, i === 0 ? "trace.zip" : `trace-${i + 1}.zip`);
        evidence.push(await deps.copyEvidence(ctx.repoRoot, from, toRel));
      }
      scenarios.push({ id: p.id, title: p.title, status: p.status, durationMs: p.durationMs, evidence });
      for (const l of p.loi) lyDo.push(`${p.id}: ${l}`);
    }
  }
  const daChayIds = new Set(scenarios.map((s) => s.id));
  const idsTuFs = new Set(deps.listSpecIds(ctx.repoRoot));
  const thieu = [...idsTuFs].filter((id) => !daChayIds.has(id));
  if (thieu.length > 0) {
    return {
      status: "fail",
      summary: `thiếu kịch bản: ${thieu.join(", ")}`,
      behaviour: { seedVersion, scenarios },
    };
  }
  // Reverse of the check above (§9(a) both directions): an id that ran but has
  // no file in e2e/ means testMatch picked up a stray spec (renamed, archived,
  // moved outside e2e/) that still happens to match S<nn>.spec.ts.
  const laHoac = [...daChayIds].filter((id) => !idsTuFs.has(id));
  if (laHoac.length > 0) {
    return {
      status: "fail",
      summary: `kịch bản đã chạy nhưng không có file trong e2e/: ${laHoac.join(", ")}`,
      behaviour: { seedVersion, scenarios },
    };
  }
  const behaviour: Behaviour = { seedVersion, scenarios };
  const hong = scenarios.filter((s) => s.status === "fail").map((s) => s.id);
  const boQua = scenarios.filter((s) => s.status === "skipped").map((s) => s.id);
  const details = [...lyDo, stderr.trim() ? `--- stderr ---\n${stderr.slice(-2000)}` : ""].filter(Boolean).join("\n");
  if (hong.length > 0) {
    return { status: "fail", summary: `${hong.length}/${scenarios.length} kịch bản fail: ${hong.join(", ")}`, details, behaviour };
  }
  // With a stack there is no legitimate skip: test.skip/fixme on one file is the
  // cheapest way to silence a red L4 while review-scenarios.md keeps promising it.
  if (boQua.length > 0) {
    return { status: "fail", summary: `${boQua.length}/${scenarios.length} kịch bản skipped (có stack thì không được skip): ${boQua.join(", ")}`, details, behaviour };
  }
  if (exitLoi.length > 0) {
    return { status: "fail", summary: `playwright ${exitLoi.join("; ")} dù mọi kịch bản pass — lỗi ngoài test (xem details)`, details, behaviour };
  }
  return { status: "pass", summary: `${scenarios.length}/${scenarios.length} kịch bản pass (${baseUrl})`, behaviour };
}
