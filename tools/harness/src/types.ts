export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface SensorContext {
  repoRoot: string;
  /**
   * Chạy một lệnh con. `cwd` là đường dẫn TƯƠNG ĐỐI so với `repoRoot` (bỏ trống
   * → chạy ở `repoRoot`). Cần cho sensor phải quét nhiều workspace trong một
   * repo, ví dụ `dependency-audit` chạy `npm audit` cho cả gốc lẫn `server/`.
   * Tương đối chỉ vô hiệu hoá đường dẫn TUYỆT ĐỐI, KHÔNG chặn `..` thoát khỏi
   * `repoRoot` — caller không được truyền input không tin cậy vào `cwd`.
   */
  runCommand(
    cmd: string,
    args: string[],
    opts?: { timeoutMs?: number; cwd?: string },
  ): Promise<CommandResult>;
  /** git diff --name-only với base ref (CI truyền vào), fallback: diff so với HEAD + untracked files */
  changedFiles(): Promise<string[]>;
}

/**
 * Category L1 của harness-spec v1.3 (đồng bộ enum `category` trong
 * spec/verification-report.schema.json — schema vendored, KHÔNG sửa tay; giá trị
 * ở đây phải là tập con hợp lệ). Mapping cho repo này (AGENTS.md §Mapping L1):
 * lint→format-lint, typecheck→typecheck, test→test, build→build,
 * secret-scan→secret-scan, migration-check→migration-check,
 * protected-paths→protected-paths, preview-health→preview-health,
 * release-smoke→release-smoke.
 */
export type SensorCategory =
  | "format-lint"
  | "typecheck"
  | "test"
  | "build"
  | "secret-scan"
  | "migration-check"
  | "protected-paths"
  | "dependency-audit"
  | "docker-build"
  | "preview-health"
  | "deploy-health"
  | "release-smoke"
  | "backup-verify"
  | "restore-drill"
  | "e2e"
  | "custom";

/**
 * Single source for the status set shared by sensor results and behaviour
 * scenarios; report.test.ts pins it against the schema enums (`$defs.sensorResult`,
 * `$defs.scenario`) so the four copies cannot drift apart silently.
 */
export const KET_QUA_STATUS = ["pass", "fail", "skipped"] as const;
export type KetQuaStatus = (typeof KET_QUA_STATUS)[number];

/** Single source for `VerificationReport.riskLevel` — report.test.ts pins it against `properties.riskLevel.enum` in the vendored schema (same pattern as KET_QUA_STATUS). */
export const RISK_LEVEL = ["low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVEL)[number];

/** harness-spec v1.3 §9 — one behaviour scenario as written into `behaviour.scenarios[]`. */
export interface Scenario {
  id: string;
  title: string;
  status: KetQuaStatus;
  durationMs: number;
  evidence: string[];
}

export interface Behaviour {
  seedVersion: string;
  scenarios: Scenario[];
}

export interface SensorOutcome {
  status: KetQuaStatus;
  summary: string;
  details?: string;
  /** Sensor tự yêu cầu human approval (vd migration destructive) — buildReport nâng risk high.
   *  Lưu ý: nếu sensor bị loại bởi --sensors thì cờ này mất theo (khác protected-paths
   *  được cli.ts recompute) — vì vậy sensor nào trả cờ này phải khai `mayRequireApproval`
   *  trên Sensor để approval.yml đưa nó vào --sensors (sensor-registry.test.ts kiểm). */
  requiresApproval?: boolean;
  /** Only the `e2e` sensor sets this; buildReport lifts it to `report.behaviour` (§9(b)). */
  behaviour?: Behaviour;
}

export interface Sensor {
  name: string;
  /** Category L1 (harness-spec) — tĩnh theo sensor, cli.ts gắn vào SensorResult. */
  category: SensorCategory;
  /** Sensor có thể trả `requiresApproval: true` — approval.yml phải chạy nó (harness-spec §7(b)),
   *  nếu không cờ mất theo khi CI lọc sensor bằng --sensors. sensor-registry.test.ts kiểm. */
  mayRequireApproval?: boolean;
  run(ctx: SensorContext): Promise<SensorOutcome>;
}

export interface SensorResult extends SensorOutcome {
  name: string;
  category: SensorCategory;
  durationMs: number;
}
