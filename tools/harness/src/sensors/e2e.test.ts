import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsePlaywrightJson, e2eSensor, type E2eDeps } from "./e2e.js";
import type { SensorContext } from "../types.js";

function spec(file: string, title: string, results: object[]) {
  return { title, file, tests: [{ results }] };
}
const pass = (ms = 100, trace?: string) => ({
  status: "passed", duration: ms,
  attachments: trace ? [{ name: "trace", path: trace, contentType: "application/zip" }] : [],
});
const fail = (ms = 50) => ({ status: "failed", duration: ms, attachments: [] });

describe("parsePlaywrightJson", () => {
  it("maps one spec file S01.spec.ts to scenario S01 with title, pass, duration and trace path", () => {
    const out = parsePlaywrightJson({
      suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "SSO đổi key", [pass(120, "/tmp/tr/trace.zip")])] }],
    });
    expect(out).toEqual([{ id: "S01", title: "SSO đổi key", status: "pass", durationMs: 120, tracePaths: ["/tmp/tr/trace.zip"], loi: [] }]);
  });

  it("collects error.message of the last result of failing tests", () => {
    const out = parsePlaywrightJson({
      suites: [{ title: "S02.spec.ts", file: "S02.spec.ts", specs: [spec("S02.spec.ts", "t", [{ status: "failed", duration: 5, error: { message: "expect(received).toBe(200)" } }])] }],
    });
    expect(out[0].loi).toEqual(["expect(received).toBe(200)"]);
  });

  it("walks nested describe suites and aggregates several tests of one file: any fail → fail, durations summed", () => {
    const out = parsePlaywrightJson({
      suites: [{
        title: "S03.spec.ts", file: "S03.spec.ts", specs: [],
        suites: [{ title: "sync", file: "S03.spec.ts", specs: [spec("S03.spec.ts", "A→B", [pass(30)]), spec("S03.spec.ts", "B→A", [fail(70)])] }],
      }],
    });
    expect(out).toEqual([{ id: "S03", title: "A→B", status: "fail", durationMs: 100, tracePaths: [], loi: [] }]);
  });

  it("timedOut and interrupted count as fail; all-skipped file → skipped", () => {
    const out = parsePlaywrightJson({
      suites: [
        { title: "S04.spec.ts", file: "S04.spec.ts", specs: [spec("S04.spec.ts", "t", [{ status: "timedOut", duration: 5 }])] },
        { title: "S05.spec.ts", file: "S05.spec.ts", specs: [spec("S05.spec.ts", "u", [{ status: "interrupted", duration: 5 }])] },
        { title: "S06.spec.ts", file: "S06.spec.ts", specs: [spec("S06.spec.ts", "v", [{ status: "skipped", duration: 0 }])] },
      ],
    });
    expect(out.map((s) => [s.id, s.status])).toEqual([["S04", "fail"], ["S05", "fail"], ["S06", "skipped"]]);
  });

  it("uses the LAST result of a test (retry wins) and ignores files that are not S<nn>.spec.ts", () => {
    const out = parsePlaywrightJson({
      suites: [
        { title: "S02.spec.ts", file: "S02.spec.ts", specs: [{ title: "x", file: "S02.spec.ts", tests: [{ results: [fail(10), pass(20)] }] }] },
        { title: "two-tabs.spec.ts", file: "two-tabs.spec.ts", specs: [spec("two-tabs.spec.ts", "legacy", [pass()])] },
      ],
    });
    expect(out).toEqual([{ id: "S02", title: "x", status: "pass", durationMs: 20, tracePaths: [], loi: [] }]);
  });

  it("file path with directories still yields the basename id; ids come out sorted", () => {
    const out = parsePlaywrightJson({
      suites: [
        { title: "e2e/S09.spec.ts", file: "e2e/S09.spec.ts", specs: [spec("e2e/S09.spec.ts", "b", [pass()])] },
        { title: "e2e/S02.spec.ts", file: "e2e/S02.spec.ts", specs: [spec("e2e/S02.spec.ts", "a", [pass()])] },
      ],
    });
    expect(out.map((s) => s.id)).toEqual(["S02", "S09"]);
  });

  it("throws on JSON that is not a Playwright report (no suites array)", () => {
    expect(() => parsePlaywrightJson({ foo: 1 })).toThrow(/suites/);
  });

  it("throws when two different `file`s share a basename (today they merge silently into one scenario)", () => {
    expect(() =>
      parsePlaywrightJson({
        suites: [
          { title: "e2e/S02.spec.ts", file: "e2e/S02.spec.ts", specs: [spec("e2e/S02.spec.ts", "a", [pass()])] },
          { title: "archive/S02.spec.ts", file: "archive/S02.spec.ts", specs: [spec("archive/S02.spec.ts", "b", [pass()])] },
        ],
      }),
    ).toThrow(/S02/);
  });
});

/** One fake per Playwright invocation: first call = project l4, second = l4-rate-limit. */
function ctxVoi(...lan: { exitCode: number; stdout: string; stderr?: string }[]): SensorContext {
  const run = vi.fn();
  for (const l of lan) run.mockResolvedValueOnce({ stderr: "", ...l });
  return { repoRoot: "/repo", runCommand: run, changedFiles: vi.fn(async () => []) };
}
const rong = { exitCode: 0, stdout: JSON.stringify({ suites: [] }) };
const depsGia = (specIds: string[] = ["S01", "S07"]): E2eDeps => ({
  copyEvidence: vi.fn(async (_root: string, _from: string, to: string) => to),
  listSpecIds: vi.fn(() => specIds),
});

describe("e2eSensor", () => {
  // On CI the `test` sensor runs inside the `Harness verify` step, which already
  // carries E2E_REQUIRED / E2E_BASE_URL / E2E_SEED_VERSION for the real e2e sensor —
  // every test starts from "no L4 env" and stubs only what it asserts on.
  beforeEach(() => {
    vi.stubEnv("E2E_REQUIRED", "");
    vi.stubEnv("E2E_BASE_URL", "");
    vi.stubEnv("E2E_SEED_VERSION", "");
  });
  // A failing assertion must not leak stubbed env into the next test.
  afterEach(() => vi.unstubAllEnvs());

  it("skipped only when E2E_BASE_URL is missing; playwright is not invoked", async () => {
    vi.stubEnv("E2E_BASE_URL", "");
    const ctx = ctxVoi(rong, rong);
    const out = await e2eSensor(depsGia()).run(ctx);
    expect(out.status).toBe("skipped");
    expect(out.summary).toContain("E2E_BASE_URL");
    expect(ctx.runCommand).not.toHaveBeenCalled();
  });

  it("E2E_REQUIRED=1 without E2E_BASE_URL → fail, not skipped (verify.yml must never lose the stack silently)", async () => {
    vi.stubEnv("E2E_BASE_URL", "");
    vi.stubEnv("E2E_REQUIRED", "1");
    const ctx = ctxVoi(rong, rong);
    const out = await e2eSensor(depsGia()).run(ctx);
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("E2E_REQUIRED");
    expect(out.behaviour).toEqual({ seedVersion: "(thiếu E2E_SEED_VERSION)", scenarios: [] });
    expect(ctx.runCommand).not.toHaveBeenCalled();
  });

  it("stack present but E2E_SEED_VERSION missing → fail (misconfigured stack, never silently green)", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "");
    const out = await e2eSensor(depsGia()).run(ctxVoi(rong, rong));
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("E2E_SEED_VERSION");
  });

  it("stack present, l4 yields 0 scenarios → fail naming the project; l4-rate-limit is not run (§9(a))", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const ctx = ctxVoi(rong, rong);
    const out = await e2eSensor(depsGia()).run(ctx);
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("l4");
    expect(out.behaviour).toEqual({ seedVersion: "2026-09-17.1", scenarios: [] });
    expect(ctx.runCommand).toHaveBeenCalledTimes(1);
  });

  it("listSpecIds names an id neither project ran → fail naming the missing id", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass()])] }] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "b", [pass()])] }] };
    const ctx = ctxVoi({ exitCode: 0, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) });
    const out = await e2eSensor(depsGia(["S01", "S02", "S07"])).run(ctx);
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("S02");
  });

  it("reverse check: a scenario ran that listSpecIds does not know about → fail naming it (testMatch picked up a spec outside e2e/), isolated from the forward 'missing' check", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass()])] }] };
    // S09 ran (from a file outside e2e/, e.g. an archived copy) but listSpecIds
    // (real e2e/ dir) only knows S01 — nothing is "missing" per the forward
    // check, isolating the reverse violation.
    const rl = { suites: [{ title: "S09.spec.ts", file: "archive/S09.spec.ts", specs: [spec("archive/S09.spec.ts", "b", [pass()])] }] };
    const ctx = ctxVoi({ exitCode: 0, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) });
    const out = await e2eSensor(depsGia(["S01"])).run(ctx);
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("S09");
  });

  it("copies each project's evidence before the next project runs (order of calls)", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const calls: string[] = [];
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "SSO", [pass(10, "/abs/trace.zip")])] }] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "429", [pass(7)])] }] };
    const runCommand = vi.fn(async (_cmd: string, args: string[]) => {
      const project = args[args.indexOf("--project") + 1];
      calls.push(`run:${project}`);
      return { exitCode: 0, stdout: JSON.stringify(project === "l4" ? l4 : rl), stderr: "" };
    });
    const ctx: SensorContext = { repoRoot: "/repo", runCommand, changedFiles: vi.fn(async () => []) };
    const deps: E2eDeps = {
      copyEvidence: vi.fn(async (_root: string, _from: string, to: string) => {
        calls.push(`copy:${to}`);
        return to;
      }),
      listSpecIds: vi.fn(() => ["S01", "S07"]),
    };
    await e2eSensor(deps).run(ctx);
    expect(calls).toEqual(["run:l4", "copy:e2e-artifacts/S01/trace.zip", "run:l4-rate-limit"]);
  });

  it("runs project l4 then l4-rate-limit, concatenates scenarios; all pass → pass; evidence copied under repoRoot", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "SSO", [pass(10, "/abs/trace.zip")])] }] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "429", [pass(7)])] }] };
    const deps = depsGia(["S01", "S07"]);
    const ctx = ctxVoi({ exitCode: 0, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) });
    const out = await e2eSensor(deps).run(ctx);
    expect(out.status).toBe("pass");
    expect(out.behaviour).toEqual({
      seedVersion: "2026-09-17.1",
      scenarios: [
        { id: "S01", title: "SSO", status: "pass", durationMs: 10, evidence: ["e2e-artifacts/S01/trace.zip"] },
        { id: "S07", title: "429", status: "pass", durationMs: 7, evidence: [] },
      ],
    });
    expect(deps.copyEvidence).toHaveBeenCalledWith("/repo", "/abs/trace.zip", "e2e-artifacts/S01/trace.zip");
    const calls = (ctx.runCommand as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1] as string[]);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(["playwright", "test", "--config", "e2e/playwright.config.ts", "--project", "l4", "--reporter=json"]);
    expect(calls[1]).toEqual(["playwright", "test", "--config", "e2e/playwright.config.ts", "--project", "l4-rate-limit", "--reporter=json"]);
  });

  it("one scenario fails → fail; summary names the ids; details carry the Playwright error message; the second project still runs", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [
      { title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass()])] },
      { title: "S02.spec.ts", file: "S02.spec.ts", specs: [spec("S02.spec.ts", "b", [{ status: "failed", duration: 50, error: { message: "toBe(200) received 401" } }])] },
    ] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "c", [pass()])] }] };
    const ctx = ctxVoi({ exitCode: 1, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) });
    const out = await e2eSensor(depsGia(["S01", "S02", "S07"])).run(ctx);
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("S02");
    expect(out.details).toContain("S02: toBe(200) received 401");
    expect(out.behaviour?.scenarios.map((s) => s.status)).toEqual(["pass", "fail", "pass"]);
    expect(ctx.runCommand).toHaveBeenCalledTimes(2);
  });

  it("playwright output is not JSON (crash before reporter) → fail with stderr in details, empty scenarios", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const out = await e2eSensor(depsGia()).run(ctxVoi({ exitCode: 1, stdout: "Error: browser missing", stderr: "boom" }, rong));
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("không trả JSON hợp lệ");
    expect(out.details).toContain("boom");
    expect(out.behaviour).toEqual({ seedVersion: "2026-09-17.1", scenarios: [] });
  });

  // Valid JSON that parsePlaywrightJson still rejects (missing
  // `suites`, or two files sharing an S<nn> basename) used to fall into the
  // SAME catch as "not JSON at all" above, with the same summary — the real
  // reason was buried in `details`. Must now be a distinct summary.
  it("playwright output is valid JSON but not the expected report shape (missing `suites`) → fail with a summary DISTINCT from the invalid-JSON case", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const out = await e2eSensor(depsGia()).run(ctxVoi({ exitCode: 0, stdout: JSON.stringify({ foo: 1 }) }, rong));
    expect(out.status).toBe("fail");
    expect(out.summary).not.toContain("không trả JSON hợp lệ");
    expect(out.details).toContain("suites");
    expect(out.behaviour).toEqual({ seedVersion: "2026-09-17.1", scenarios: [] });
  });
  it("a scenario whose tests are all skipped → fail naming it (with a stack, skip is never green); behaviour keeps status skipped", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [
      { title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass()])] },
      { title: "S02.spec.ts", file: "S02.spec.ts", specs: [spec("S02.spec.ts", "b", [{ status: "skipped", duration: 0 }])] },
    ] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "c", [pass()])] }] };
    const out = await e2eSensor(depsGia(["S01", "S02", "S07"])).run(ctxVoi({ exitCode: 0, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) }));
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("S02");
    expect(out.behaviour?.scenarios.map((s) => [s.id, s.status])).toEqual([["S01", "pass"], ["S02", "skipped"], ["S07", "pass"]]);
  });

  it("copyEvidence throws → fail WITH behaviour (report stays schema-valid) and the cause in details", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass(10, "/abs/trace.zip")])] }] };
    const deps: E2eDeps = {
      copyEvidence: vi.fn(async () => { throw new Error("ENOENT: /abs/trace.zip"); }),
      listSpecIds: vi.fn(() => ["S01", "S07"]),
    };
    const out = await e2eSensor(deps).run(ctxVoi({ exitCode: 0, stdout: JSON.stringify(l4) }, rong));
    expect(out.status).toBe("fail");
    expect(out.details).toContain("ENOENT: /abs/trace.zip");
    expect(out.behaviour).toEqual({ seedVersion: "2026-09-17.1", scenarios: [] });
  });

  it("playwright exit code ≠ 0 with every scenario passed (global errors[]) → fail, errors in details", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [spec("S01.spec.ts", "a", [pass()])] }], errors: [{ message: "globalTeardown blew up" }] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "c", [pass()])] }] };
    const out = await e2eSensor(depsGia()).run(ctxVoi({ exitCode: 1, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) }));
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("exit 1");
    expect(out.details).toContain("globalTeardown blew up");
  });

  it("a test Playwright marks status 'unexpected' (test.fail() that passed) counts as fail even though its result says passed", async () => {
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "2026-09-17.1");
    const l4 = { suites: [{ title: "S01.spec.ts", file: "S01.spec.ts", specs: [{ title: "a", file: "S01.spec.ts", tests: [{ status: "unexpected", results: [pass()] }] }] }] };
    const rl = { suites: [{ title: "S07.spec.ts", file: "S07.spec.ts", specs: [spec("S07.spec.ts", "c", [pass()])] }] };
    const out = await e2eSensor(depsGia()).run(ctxVoi({ exitCode: 1, stdout: JSON.stringify(l4) }, { exitCode: 0, stdout: JSON.stringify(rl) }));
    expect(out.status).toBe("fail");
    expect(out.summary).toContain("S01");
  });
});
