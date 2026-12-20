import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Deep import có chủ đích: ajv 8.20.0 chưa có exports map nên subpath "ajv/2020" không tồn tại.
import Ajv2020Module from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it, vi } from "vitest";
import { DETAILS_MD_MAX, buildReport, renderMarkdown } from "./report.js";
import { e2eSensor } from "./sensors/e2e.js";
import { KET_QUA_STATUS, RISK_LEVEL, type SensorCategory, type SensorResult } from "./types.js";

// Interop CJS↔ESM (NodeNext): tsc thấy namespace CJS, Vitest thấy function/class — cả hai
// đều có `.default` trỏ về export chính (dist gán module.exports = X; exports.default = X).
const Ajv2020 = Ajv2020Module.default;
const addFormats = addFormatsModule.default;

const results: SensorResult[] = [
  { name: "lint", category: "format-lint", status: "pass", summary: "ok", durationMs: 10 },
  { name: "test", category: "test", status: "fail", summary: "test suite failed", durationMs: 5 },
];

describe("buildReport", () => {
  it("aggregates pass/fail and computes risk + approval", () => {
    const r = buildReport({
      branch: "feature/x",
      commit: "abc123",
      filesChanged: 3,
      results,
      protectedPathsTouched: ["packages/db/migrations/0002_x.sql"],
    });
    expect(r.passed).toBe(false);
    expect(r.riskLevel).toBe("high");
    expect(r.humanApprovalRequired).toBe(true);
  });

  it("low risk when all pass and no protected paths", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results: [results[0]!],
      protectedPathsTouched: [],
    });
    expect(r.passed).toBe(true);
    expect(r.riskLevel).toBe("low");
    expect(r.humanApprovalRequired).toBe(false);
  });

  it("all pass NHƯNG chạm protected path → risk medium + human approval (kịch bản cốt lõi template)", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results: [ok("lint", "format-lint")],
      protectedPathsTouched: ["scripts/backup.sh"],
    });
    expect(r.passed).toBe(true);
    expect(r.riskLevel).toBe("medium");
    expect(r.humanApprovalRequired).toBe(true);
    expect(r.summary).toContain("cần human approval");
  });

  it("giữ category L1 của từng sensor trong report (đồng bộ enum schema harness-spec)", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results,
      protectedPathsTouched: [],
    });
    expect(r.checks.map((c) => c.category)).toEqual(["format-lint", "test"]);
  });
});

const ok = (name: string, category: SensorCategory = "custom"): SensorResult => ({
  name,
  category,
  status: "pass",
  summary: "ok",
  durationMs: 1,
});

describe("buildReport M3 fields", () => {
  it("gắn task và previewUrl khi được truyền", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 0,
      results: [ok("lint")],
      protectedPathsTouched: [],
      task: "preview-health pr-9",
      previewUrl: "https://pr-9.example.test",
    });
    expect(r.task).toBe("preview-health pr-9");
    expect(r.previewUrl).toBe("https://pr-9.example.test");
  });

  it("tự sinh summary đếm pass/tổng + risk", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results: [
        ok("lint"),
        { name: "test", category: "test", status: "fail", summary: "x", durationMs: 1 },
      ],
      protectedPathsTouched: [],
    });
    expect(r.summary).toBe("1/2 checks pass · risk medium");
  });

  it("sensor requiresApproval ép humanApprovalRequired=true và risk high", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results: [{ ...ok("test", "test"), requiresApproval: true }],
      protectedPathsTouched: [],
    });
    expect(r.humanApprovalRequired).toBe(true);
    expect(r.riskLevel).toBe("high");
    expect(r.summary).toContain("cần human approval");
  });

  it("renderMarkdown in task/previewUrl/summary khi có", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 0,
      results: [ok("lint")],
      protectedPathsTouched: [],
      task: "t",
      previewUrl: "https://x.example",
    });
    const md = renderMarkdown(r);
    expect(md).toContain("- Task: t");
    expect(md).toContain("- Preview URL: https://x.example");
    expect(md).toContain("- Summary:");
  });
});

const schemaPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "spec",
  "verification-report.schema.json",
);

describe("harness-spec conformance", () => {
  const report = buildReport({
    branch: "main",
    commit: "abc1234",
    filesChanged: 2,
    results: [
      { name: "lint", category: "format-lint", status: "pass", summary: "ok", durationMs: 10 },
      {
        name: "protected-paths",
        category: "protected-paths",
        status: "pass",
        summary: "ok",
        durationMs: 5,
        requiresApproval: true,
      },
    ],
    protectedPathsTouched: ["infra/x"],
    task: "t",
    previewUrl: "https://x",
  });

  it("gắn specVersion 1.3", () => {
    expect(report.specVersion).toBe("1.3");
  });

  it("report pass JSON Schema vendored (harness-spec v1.3 §3)", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));
    const roundTripped = JSON.parse(JSON.stringify(report)); // như file thật: drop undefined
    expect(validate(roundTripped), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });
});

describe("renderMarkdown", () => {
  it("renders a table with one row per sensor", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results,
      protectedPathsTouched: [],
    });
    const md = renderMarkdown(r);
    expect(md).toContain("| lint | pass |");
    expect(md).toContain("| test | fail |");
  });

  it("escapes pipes and newlines in cell content so a row stays a single row", () => {
    const r = buildReport({
      branch: "b",
      commit: "c",
      filesChanged: 1,
      results: [
        {
          name: "lint",
          category: "format-lint",
          status: "fail" as const,
          summary: "a | b\nc",
          durationMs: 1,
        },
      ],
      protectedPathsTouched: [],
    });
    const md = renderMarkdown(r);
    expect(md).toContain("| lint | fail | a \\| b c |");
    const rowLines = md.split("\n").filter((l) => l.includes("a \\| b c"));
    expect(rowLines).toHaveLength(1);
  });
});

const fail = (name: string, details?: string): SensorResult => ({
  name,
  category: "custom",
  status: "fail",
  summary: "hỏng",
  durationMs: 1,
  ...(details === undefined ? {} : { details }),
});

const mdCho = (results: SensorResult[]): string =>
  renderMarkdown(
    buildReport({ branch: "b", commit: "c", filesChanged: 1, results, protectedPathsTouched: [] }),
  );

describe("renderMarkdown — khối details của sensor fail", () => {
  it("in details của sensor fail thành khối riêng DƯỚI bảng, giữ nguyên xuống dòng", () => {
    const md = mdCho([fail("test", "dòng một\ndòng hai")]);
    expect(md).toContain("### Chi tiết sensor fail");
    expect(md).toContain("#### test");
    expect(md).toContain("dòng một\ndòng hai");
    expect(md.indexOf("### Chi tiết sensor fail")).toBeGreaterThan(md.indexOf("| Sensor | Status |"));
  });

  it("không in details của sensor pass hoặc skipped", () => {
    const md = mdCho([
      { ...ok("lint"), details: "bí mật của pass" },
      { ...ok("build"), status: "skipped", details: "bí mật của skipped" },
    ]);
    expect(md).not.toContain("bí mật của pass");
    expect(md).not.toContain("bí mật của skipped");
    expect(md).not.toContain("### Chi tiết sensor fail");
  });

  it("không in mục Chi tiết khi sensor fail không kèm details", () => {
    const md = mdCho([fail("test")]);
    expect(md).not.toContain("### Chi tiết sensor fail");
  });

  it("cắt details vượt trần, giữ ĐUÔI và nói rõ đã cắt bao nhiêu", () => {
    const dai = `ĐẦU-BỊ-CẮT${"x".repeat(DETAILS_MD_MAX)}ĐUÔI-GIỮ-LẠI`;
    const md = mdCho([fail("test", dai)]);
    expect(md).toContain("ĐUÔI-GIỮ-LẠI");
    expect(md).not.toContain("ĐẦU-BỊ-CẮT");
    expect(md).toContain(`đã cắt: chỉ giữ ${DETAILS_MD_MAX} ký tự cuối trong tổng ${dai.length}`);
  });

  it("không nói đã cắt khi details vừa đúng trần", () => {
    const md = mdCho([fail("test", "y".repeat(DETAILS_MD_MAX))]);
    expect(md).not.toContain("đã cắt");
  });

  it("dùng rào dài hơn chuỗi backtick trong details để khối không vỡ", () => {
    const md = mdCho([fail("test", "```ts\nconst a = 1;\n```")]);
    expect(md).toContain("````\n```ts\nconst a = 1;\n```\n````");
  });

  it("in một khối cho mỗi sensor fail có details", () => {
    const md = mdCho([fail("test", "lỗi A"), fail("build", "lỗi B")]);
    expect(md).toContain("#### test");
    expect(md).toContain("#### build");
    expect(md).toContain("lỗi A");
    expect(md).toContain("lỗi B");
  });
});

describe("schema vendored — khoá nguồn đồng bộ", () => {
  const doc = (ten: string) =>
    JSON.parse(
      readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "spec", ten), "utf8"),
    ) as { $comment: string; $defs?: Record<string, unknown> };

  it.each([
    ["verification-report.schema.json", "harness-spec@37a515c"],
    ["protected-paths.schema.json", "harness-spec@ec5de2c"],
  ])("%s ghi đúng commit nguồn đã vendor", (ten, commit) => {
    expect(doc(ten).$comment).toContain(commit);
  });

  it("status union của SensorOutcome/Scenario (types.ts) trùng enum $defs.sensorResult và $defs.scenario", () => {
    const defs = doc("verification-report.schema.json").$defs as Record<string, { properties: Record<string, { enum?: string[] }> }>;
    expect(defs.sensorResult.properties.status.enum).toEqual([...KET_QUA_STATUS]);
    expect(defs.scenario.properties.status.enum).toEqual([...KET_QUA_STATUS]);
  });

  it("verification-report giữ đủ $defs của harness-spec v1.3 (§5a + §9)", () => {
    expect(Object.keys(doc("verification-report.schema.json").$defs ?? {})).toEqual(
      expect.arrayContaining(["notApplicableList", "categoryRequired", "sensorResult", "scenario", "behaviour"]),
    );
  });

  it("riskLevel union (types.ts) trùng enum properties.riskLevel của schema", () => {
    const schema = doc("verification-report.schema.json") as unknown as { properties: { riskLevel: { enum: string[] } } };
    expect(schema.properties.riskLevel.enum).toEqual([...RISK_LEVEL]);
  });
});

describe("harness-spec 1.3 — behaviour (§9)", () => {
  const base = { branch: "b", commit: "c", filesChanged: 1, protectedPathsTouched: [] as string[] };
  const behaviour = {
    seedVersion: "2026-09-17.1",
    scenarios: [{ id: "S01", title: "SSO", status: "pass" as const, durationMs: 10, evidence: ["e2e-artifacts/S01/trace.zip"] }],
  };

  it("gắn specVersion 1.3", () => {
    expect(buildReport({ ...base, results: [] }).specVersion).toBe("1.3");
  });

  it("nâng behaviour từ sensor e2e lên top-level và gỡ khỏi check", () => {
    const r = buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "1/1", durationMs: 5, behaviour }],
    });
    expect(r.behaviour).toEqual(behaviour);
    expect(r.checks[0]).not.toHaveProperty("behaviour");
  });

  it("không có sensor e2e → không có behaviour", () => {
    expect(buildReport({ ...base, results: [] }).behaviour).toBeUndefined();
  });

  it("report có e2e pass + behaviour đi qua schema 1.3; e2e pass mà thiếu behaviour thì KHÔNG", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));
    const ok = buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "1/1", durationMs: 5, behaviour }],
    });
    expect(validate(JSON.parse(JSON.stringify(ok))), JSON.stringify(validate.errors)).toBe(true);
    const thieu = JSON.parse(JSON.stringify(ok)) as Record<string, unknown>;
    delete thieu.behaviour;
    expect(validate(thieu)).toBe(false);
    const skipped = buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "skipped", summary: "no stack", durationMs: 1 }],
    });
    expect(validate(JSON.parse(JSON.stringify(skipped)))).toBe(true);
  });

  it("behaviour.scenarios không được trùng id (§9(b) — schema không diễn đạt được, repo tự khoá)", () => {
    // The e2e sensor aggregates per file so duplicates cannot arise there;
    // buildReport must still reject them instead of passing them into the report.
    const trung = { seedVersion: "v", scenarios: [behaviour.scenarios[0], behaviour.scenarios[0]] };
    expect(() => buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "x", durationMs: 1, behaviour: trung }],
    })).toThrow(/trùng id/);
  });

  it("buildReport tự chặn: sensor e2e status pass nhưng behaviour.scenarios rỗng (smart-constructor guard, không chỉ dựa vào schema hay logic riêng của e2eSensor)", () => {
    expect(() => buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "0/0", durationMs: 1, behaviour: { seedVersion: "v", scenarios: [] } }],
    })).toThrow(/scenarios rỗng/);
  });

  it("e2e pass + behaviour.scenarios rỗng KHÔNG hợp lệ theo schema vendored (chặn re-vendor làm rơi allOf[2], §9(a)) — mutate JSON trực tiếp, KHÔNG qua buildReport vì buildReport tự throw trước", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));
    const okReport = buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "1/1", durationMs: 5, behaviour }],
    });
    const rong = JSON.parse(JSON.stringify(okReport)) as { behaviour: { scenarios: unknown[] } };
    rong.behaviour.scenarios = [];
    expect(validate(rong)).toBe(false);
  });

  it("renderMarkdown in bảng kịch bản khi có behaviour", () => {
    const md = renderMarkdown(buildReport({
      ...base,
      results: [{ name: "e2e", category: "e2e", status: "pass", summary: "1/1", durationMs: 5, behaviour }],
    }));
    expect(md).toContain("### Kịch bản hành vi (seed 2026-09-17.1)");
    expect(md).toContain("| S01 | pass | SSO | e2e-artifacts/S01/trace.zip |");
  });

  it("sentinel '(thiếu E2E_SEED_VERSION)' vẫn hợp lệ với schema (behaviour.seedVersion minLength 1)", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));
    const r = buildReport({
      ...base,
      results: [{
        name: "e2e", category: "e2e", status: "fail", summary: "thiếu seed", durationMs: 1,
        behaviour: { seedVersion: "(thiếu E2E_SEED_VERSION)", scenarios: [] },
      }],
    });
    expect(validate(JSON.parse(JSON.stringify(r))), JSON.stringify(validate.errors)).toBe(true);
  });

  it("e2eSensor output (E2E_SEED_VERSION thiếu) round-trip qua buildReport vẫn hợp lệ với schema", async () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, "utf8")));
    vi.stubEnv("E2E_BASE_URL", "http://127.0.0.1:4173");
    vi.stubEnv("E2E_SEED_VERSION", "");
    const outcome = await e2eSensor({
      copyEvidence: async (_root, _from, to) => to,
      listSpecIds: () => [],
    }).run({
      repoRoot: "/repo",
      runCommand: async () => { throw new Error("runCommand must not be called — missing seed fails before any project runs"); },
      changedFiles: async () => [],
    });
    vi.unstubAllEnvs();
    const r = buildReport({ ...base, results: [{ name: "e2e", category: "e2e", durationMs: 1, ...outcome }] });
    expect(validate(JSON.parse(JSON.stringify(r))), JSON.stringify(validate.errors)).toBe(true);
  });
});
