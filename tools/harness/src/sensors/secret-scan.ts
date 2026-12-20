/**
 * Regex tripwire cho secrets lộ trong changed files — KHÔNG thay thế công cụ
 * chuyên dụng (gitleaks/trufflehog). Known misses: secret mã hoá base64,
 * high-entropy strings không có prefix quen thuộc, secret bị tách/nối chuỗi.
 */
import type { Sensor } from "../types.js";
import { readFile } from "node:fs/promises";
import path from "node:path";

const PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "anthropic-key", re: /sk-ant-[a-zA-Z0-9-]{16,}/ },
  // (?!ant-) để key anthropic không bị đếm hai lần
  { name: "openai-key", re: /sk-(?!ant-)[A-Za-z0-9_-]{32,}/ },
  { name: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private-key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "github-token", re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  // Key agent của chính repo này (`nk:<user.id>:<sha256 hex>`, cấp ở
  // "Quản lý key") — mở toàn bộ /api/agent/* của một admin. `.mcp.json` ở
  // gốc repo là nơi nó dễ lọt vào nhất; `.gitignore` chỉ đỡ được trong repo
  // này, còn sensor thì quét mọi diff.
  { name: "agent-key", re: /\bnk:[A-Za-z0-9._-]+:[0-9a-f]{64}\b/ },
];

// scheme://user:pass@host với pass >= 8 ký tự ("pass" ngắn để regex bên dưới không tự match comment này)
const URL_CREDENTIALS_RE = /[a-z][a-z0-9+.-]*:\/\/[^:/\s]+:([^@/\s]{8,})@/gi;
// Placeholder dev/CI đã biết — không phải secret thật nên được miễn trừ
// (documented exception). notion-test không có compose/dev-password nào;
// giữ hai placeholder chung cho ví dụ trong docs/CI.
const PLACEHOLDER_PASSWORDS = /^(ci-secret|change-me)$/;

export interface Finding {
  file: string;
  pattern: string;
}

export function scanContent(file: string, content: string): Finding[] {
  const findings: Finding[] = PATTERNS.filter((p) => p.re.test(content)).map((p) => ({
    file,
    pattern: p.name,
  }));
  for (const m of content.matchAll(URL_CREDENTIALS_RE)) {
    if (!PLACEHOLDER_PASSWORDS.test(m[1] ?? "")) {
      findings.push({ file, pattern: "url-credentials" });
      break;
    }
  }
  return findings;
}

export const secretScanSensor: Sensor = {
  name: "secret-scan",
  category: "secret-scan",
  async run(ctx) {
    const files = await ctx.changedFiles();
    const findings: Finding[] = [];
    for (const f of files) {
      try {
        const content = await readFile(path.join(ctx.repoRoot, f), "utf8");
        findings.push(...scanContent(f, content));
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        // ENOENT: file bị xóa trong diff; EISDIR: git liệt kê thư mục (submodule).
        // Mọi lỗi khác phải nổ to — gate không được lặng lẽ pass file đọc không được.
        if (code !== "ENOENT" && code !== "EISDIR") throw err;
      }
    }
    if (findings.length === 0)
      return { status: "pass", summary: `no secrets in ${files.length} changed files` };
    return {
      status: "fail",
      summary: `${findings.length} potential secret(s) found`,
      details: findings.map((f) => `${f.file}: ${f.pattern}`).join("\n"),
    };
  },
};
