import type { KetQuaStatus, Sensor, SensorContext } from "../types.js";

export interface AuditCounts {
  info: number;
  low: number;
  moderate: number;
  high: number;
  critical: number;
}

const SEVERITIES = ["info", "low", "moderate", "high", "critical"] as const;

/**
 * Parser TỐI GIẢN có chủ đích (quyết định P4b): chỉ đọc 5 số đếm ở
 * `metadata.vulnerabilities` của `npm audit --json`. Không đọc cây
 * `vulnerabilities` chi tiết — parser cũ (pnpm-audit-v1) chết vì bám vào shape
 * chi tiết, và shape đó đã đổi giữa các bản npm. 5 số đếm là phần ổn định nhất.
 */
export function parseNpmAuditCounts(stdout: string): AuditCounts | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { error: "stdout không phải JSON" };
  }
  const meta = (parsed as { metadata?: { vulnerabilities?: unknown } })?.metadata?.vulnerabilities;
  if (typeof meta !== "object" || meta === null) {
    return { error: "thiếu metadata.vulnerabilities — shape npm audit đã đổi?" };
  }
  const counts = {} as AuditCounts;
  for (const sev of SEVERITIES) {
    const value = (meta as Record<string, unknown>)[sev];
    if (typeof value !== "number") {
      return { error: `metadata.vulnerabilities.${sev} không phải số — shape npm audit đã đổi?` };
    }
    counts[sev] = value;
  }
  return counts;
}

/** Dấu hiệu không chạm được registry — skipped (verify local offline không bị chặn oan). */
const OFFLINE_RE = /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|network request/i;

/** Một lượt quét: một workspace có lockfile riêng. */
interface Workspace {
  ten: string;
  /** Tương đối so với repoRoot; undefined = gốc repo. */
  cwd: string | undefined;
  args: string[];
}

/**
 * The repo has exactly FOUR lockfiles: root, `server/`, `mcp/` and `mobile/`
 * (tools/harness shares the root one). `dependency-audit.test.ts` globs the
 * whole repo to pin this — a lockfile not listed here turns that test red.
 *
 * `mobile/` holds the Capacitor shell; its `dependencies` (core, plugins,
 * native platforms, CLI) are what ship in the app, so `--omit=dev` loses
 * nothing there.
 *
 * `--omit=dev` applies to `server/` AND `mcp/`: the trade-off is that the dev
 * deps of those two workspaces only ever run on the CI runner (`npm ci
 * --prefix …` in the CI workflows) — still a real supply-chain
 * surface, but a smaller one that never serves production directly. `mcp/`
 * is published to npm with `dependencies` (`@modelcontextprotocol/sdk`,
 * `zod`) being exactly what runs on the user's PC via `npx`;
 * `devDependencies` (typescript, @types/node) only feed the build step and
 * are never installed for package users. The root is the opposite — it
 * builds a static bundle, so its dev deps (vite, vitest…) ARE the artifact's
 * real supply chain and must stay in scope, otherwise the gate is blind to a
 * supply-chain attack.
 */
export const WORKSPACES: Workspace[] = [
  { ten: "gốc", cwd: undefined, args: ["audit", "--json"] },
  { ten: "server", cwd: "server", args: ["audit", "--json", "--omit=dev"] },
  { ten: "mcp", cwd: "mcp", args: ["audit", "--json", "--omit=dev"] },
  { ten: "mobile", cwd: "mobile", args: ["audit", "--json", "--omit=dev"] },
];

interface KetQuaLuot {
  ten: string;
  status: KetQuaStatus;
  summary: string;
  details?: string;
}

async function chayMotLuot(
  ctx: SensorContext,
  ws: Workspace,
  onCI: boolean,
): Promise<KetQuaLuot> {
  // KHÔNG dùng exitCode làm tín hiệu lỗi: `npm audit` exit != 0 khi CÓ lỗ hổng —
  // đường thành công của sensor này bao gồm cả exit 1.
  // 300s chứ không phải 120s: đo trên máy dev, `npm audit --json` ở
  // workspace gốc mất 229s một mình. Mốc 120s cũ nằm SÁT dưới thời gian chạy
  // thật, nên sensor đỏ ngắt quãng — một PR đỏ ba lần liên tiếp với ba kiểu
  // hỏng khác nhau (lần thì gốc timeout, lần thì `server/` timeout ở 122,5s),
  // trong khi diff không đụng file dependency nào. Một gate đỏ ngẫu nhiên còn
  // tệ hơn không có gate: nó dạy người đọc bỏ qua bảng sensor.
  //
  // KHÔNG thu hẹp phạm vi quét để chạy nhanh hơn: `--omit=dev` cho workspace gốc
  // đã thử và registry trả 400, mà kể cả chạy được thì cũng làm gate mù với
  // supply-chain của chính artifact build ra (xem docblock WORKSPACES).
  const res = await ctx.runCommand("npm", ws.args, { timeoutMs: 300_000, cwd: ws.cwd });
  const counts = parseNpmAuditCounts(res.stdout);
  if ("error" in counts) {
    const combined = `${res.stdout}\n${res.stderr}`;
    if (OFFLINE_RE.test(combined)) {
      return onCI
        ? {
            ten: ws.ten,
            status: "fail",
            summary: "không chạm được registry trên CI — audit chưa từng chạy, không thể coi là đạt",
            details: combined.slice(0, 2000),
          }
        : {
            ten: ws.ten,
            status: "skipped",
            summary: "không chạm được registry (offline?) — bỏ qua audit; chỉ chấp nhận ngoài CI",
            details: res.stderr.slice(0, 500),
          };
    }
    return {
      ten: ws.ten,
      status: "fail",
      summary: `không đọc được output của npm audit: ${counts.error}`,
      details: combined.slice(0, 2000),
    };
  }
  const tomTat = `critical=${counts.critical} high=${counts.high} moderate=${counts.moderate} low=${counts.low} info=${counts.info}`;
  if (counts.critical + counts.high > 0) {
    return { ten: ws.ten, status: "fail", summary: `lỗ hổng high/critical: ${tomTat}` };
  }
  return { ten: ws.ten, status: "pass", summary: tomTat };
}

export function dependencyAuditSensor(options: { ciMode?: boolean } = {}): Sensor {
  return {
    name: "dependency-audit",
    category: "dependency-audit",
    async run(ctx) {
      // buildReport tính `passed = !results.some(status === "fail")` → `skipped`
      // ĐƯỢC COI NHƯ PASS. Trên CI (required check của main + gate deploy) mà quy
      // một sự cố mạng thành skipped nghĩa là gate tự tắt im lặng: một PR mang lỗ
      // hổng high/critical thật vẫn xanh. Local thì ngược lại — offline là bình
      // thường, không được chặn oan. Nên nhánh offline chỉ skip khi KHÔNG ở CI.
      const onCI = options.ciMode ?? process.env.CI === "true";
      // TUẦN TỰ, không Promise.all: `npm audit` nặng cả mạng lẫn CPU, chạy song
      // song trên runner nhỏ chỉ làm chậm hơn — và thứ tự lượt là thứ test khoá.
      const luot: KetQuaLuot[] = [];
      for (const ws of WORKSPACES) luot.push(await chayMotLuot(ctx, ws, onCI));

      const tomTat = luot.map((l) => `${l.ten}: ${l.summary}`).join(" | ");
      const hong = luot.filter((l) => l.status === "fail");
      if (hong.length > 0) {
        return {
          status: "fail",
          summary: tomTat,
          details: hong.map((l) => `[${l.ten}] ${l.details ?? l.summary}`).join("\n\n"),
        };
      }
      // Có lượt skipped mà kết luận "pass" là nói dối: pass ở đây nghĩa là đã quét
      // CẢ HAI workspace, mà thực tế chưa. skipped tính như pass ở buildReport nên
      // hậu quả vận hành giống nhau — nhưng báo cáo phải nói đúng thứ đã xảy ra.
      if (luot.some((l) => l.status === "skipped")) {
        return { status: "skipped", summary: tomTat };
      }
      return { status: "pass", summary: tomTat };
    },
  };
}
