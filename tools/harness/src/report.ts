import type { Behaviour, RiskLevel, SensorResult } from "./types.js";

/** harness-spec version mà report này tuân thủ (vendored schema: spec/) */
export const SPEC_VERSION = "1.3";

/**
 * Trần độ dài mỗi khối `details` khi render Markdown (ký tự). Vượt trần thì giữ
 * ĐUÔI — cùng hướng với `truncateDetails` của command-sensor, vì lỗi thật gần
 * như luôn nằm ở cuối output lệnh. Trần đặt thấp hơn trần 4000 của sensor: bảng
 * Markdown này dán thẳng vào PR/summary CI, không phải kho chứa log.
 */
export const DETAILS_MD_MAX = 2000;

export interface VerificationReport {
  specVersion: string;
  branch: string;
  commit: string;
  filesChanged: number;
  riskLevel: RiskLevel;
  checks: SensorResult[];
  protectedPathsTouched: string[];
  humanApprovalRequired: boolean;
  passed: boolean;
  /** ISO timestamp */
  generatedAt: string;
  /** harness-spec §3 — nhãn task của run (vd "preview-health pr-9"), từ cờ --task */
  task?: string;
  /** harness-spec §3 — URL preview nếu run gắn với 1 preview (env PREVIEW_URL) */
  previewUrl?: string;
  /** harness-spec §3 — 1 dòng tổng hợp tự sinh */
  summary: string;
  /** harness-spec v1.3 §9 — lifted from the (single) sensor result that carries it; absent when no `e2e` sensor ran. */
  behaviour?: Behaviour;
}

export function buildReport(input: {
  branch: string;
  commit: string;
  filesChanged: number;
  results: SensorResult[];
  protectedPathsTouched: string[];
  task?: string;
  previewUrl?: string;
}): VerificationReport {
  const passed = !input.results.some((r) => r.status === "fail");
  const protectedTouched = input.protectedPathsTouched.length > 0;
  const approvalFromChecks = input.results.some((r) => r.requiresApproval);
  const riskFactors = Number(!passed) + Number(protectedTouched);
  // Sensor tự cờ requiresApproval (destructive SQL...) = high vô điều kiện.
  const riskLevel = approvalFromChecks
    ? "high"
    : riskFactors === 2
      ? "high"
      : riskFactors === 1
        ? "medium"
        : "low";
  const humanApprovalRequired = protectedTouched || approvalFromChecks;
  const passCount = input.results.filter((r) => r.status === "pass").length;
  const summary =
    `${passCount}/${input.results.length} checks pass · risk ${riskLevel}` +
    (humanApprovalRequired ? " · cần human approval" : "");

  // §9(b): the behaviour block belongs to the report, not to a check. Strip it
  // from the SensorResult so the checks[] items stay plain sensorResult shapes.
  const coBehaviour = input.results.find((r) => r.behaviour !== undefined);
  const checks = input.results.map(({ behaviour: _b, ...rest }) => rest);
  if (coBehaviour?.behaviour !== undefined) {
    const ids = coBehaviour.behaviour.scenarios.map((s) => s.id);
    if (new Set(ids).size !== ids.length) throw new Error(`behaviour.scenarios trùng id: ${ids.join(", ")}`);
    // §9(a) smart-constructor guard: a report claiming e2e `pass` with 0
    // scenarios means the stack existed but nothing ran — the schema's
    // allOf[2] rejects this shape too (report.test.ts pins that separately),
    // but buildReport must not depend solely on a re-vendor keeping that
    // clause, nor solely on e2eSensor's own per-project 0-scenario check.
    if (coBehaviour.status === "pass" && coBehaviour.behaviour.scenarios.length === 0) {
      throw new Error("behaviour: sensor e2e status pass nhưng scenarios rỗng (§9(a))");
    }
  }

  return {
    specVersion: SPEC_VERSION,
    branch: input.branch,
    commit: input.commit,
    filesChanged: input.filesChanged,
    riskLevel,
    checks,
    protectedPathsTouched: input.protectedPathsTouched,
    humanApprovalRequired,
    passed,
    generatedAt: new Date().toISOString(),
    task: input.task,
    previewUrl: input.previewUrl,
    summary,
    behaviour: coBehaviour?.behaviour,
  };
}

/**
 * Rào code fence đủ dài để nội dung không xé khối: Markdown đóng fence ở chuỗi
 * backtick ĐẦU TIÊN dài bằng rào, nên rào phải dài hơn chuỗi backtick dài nhất
 * bên trong (output lệnh rất hay chứa ```).
 */
function raoFence(noiDung: string): string {
  const daiNhat = Math.max(0, ...[...noiDung.matchAll(/`+/g)].map((m) => m[0].length));
  return "`".repeat(Math.max(3, daiNhat + 1));
}

/**
 * Khối `details` của các sensor fail, in DƯỚI bảng. Không nhét được vào ô bảng
 * vì `esc()` bóp mọi xuống dòng thành space — details nhiều dòng sẽ mất sạch
 * cấu trúc. Sensor pass/skipped không in: chỉ ca đỏ mới cần lý do.
 */
function khoiDetails(checks: SensorResult[]): string[] {
  const coDetails = checks.filter((c) => c.status === "fail" && c.details);
  if (coDetails.length === 0) return [];
  const lines = ["", "### Chi tiết sensor fail"];
  for (const c of coDetails) {
    const goc = c.details!.replace(/\r\n/g, "\n");
    const daCat = goc.length > DETAILS_MD_MAX;
    const noiDung = daCat ? goc.slice(-DETAILS_MD_MAX) : goc;
    const rao = raoFence(noiDung);
    lines.push("", `#### ${c.name}`);
    if (daCat) {
      lines.push("", `_…(đã cắt: chỉ giữ ${DETAILS_MD_MAX} ký tự cuối trong tổng ${goc.length})_`);
    }
    lines.push("", rao, noiDung, rao);
  }
  return lines;
}

function khoiBehaviour(b: Behaviour | undefined): string[] {
  if (b === undefined) return [];
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  return [
    "",
    `### Kịch bản hành vi (seed ${esc(b.seedVersion)})`,
    "",
    "| id | Status | Kịch bản | Chứng cứ |",
    "| --- | --- | --- | --- |",
    ...b.scenarios.map((s) => `| ${s.id} | ${s.status} | ${esc(s.title)} | ${s.evidence.map(esc).join(", ")} |`),
  ];
}

export function renderMarkdown(r: VerificationReport): string {
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  const lines = [
    "## Agent Harness Verification Report",
    "",
    `- Branch: ${r.branch}`,
    `- Commit: ${r.commit}`,
    ...(r.task ? [`- Task: ${r.task}`] : []),
    ...(r.previewUrl ? [`- Preview URL: ${r.previewUrl}`] : []),
    `- Summary: ${r.summary}`,
    `- Files changed: ${r.filesChanged}`,
    `- Risk level: **${r.riskLevel}**`,
    `- Human approval required: ${r.humanApprovalRequired ? "yes" : "no"}`,
    `- Passed: ${r.passed ? "yes" : "no"}`,
    `- Generated at: ${r.generatedAt}`,
    "",
    "| Sensor | Status | Summary |",
    "| --- | --- | --- |",
    ...r.checks.map((c) => `| ${esc(c.name)} | ${esc(c.status)} | ${esc(c.summary)} |`),
    ...khoiDetails(r.checks),
    ...khoiBehaviour(r.behaviour),
  ];
  if (r.protectedPathsTouched.length > 0) {
    lines.push("", "### Protected paths touched", ...r.protectedPathsTouched.map((p) => `- ${p}`));
  }
  return lines.join("\n");
}
