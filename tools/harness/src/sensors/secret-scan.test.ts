import { describe, expect, it } from "vitest";
import { scanContent } from "./secret-scan.js";

// Fixtures được ghép chuỗi (join/concat) để pattern secret KHÔNG xuất hiện
// nguyên văn trong file này — tránh việc secret-scan sensor tự flag chính
// test của nó khi file nằm trong changed files. KHÔNG allowlist test file
// trong sensor (sẽ làm yếu gate).
const anthropicKey = ["sk-ant-api03", "abc123def456ghi789"].join("-");
const awsKey = "AKIA" + "IOSFODNN7EXAMPLE";
const pemHeader = ["-----BEGIN RSA", "PRIVATE KEY-----"].join(" ");
const openaiKey = "sk-" + "proj_AbC123def456ghi789jkl012mno345pqr";
const realLookingPw = "S3cure" + "RealPw99";
// gh p_ + ≥20 alnum — ghép chuỗi để `ghp_...` không xuất hiện nguyên văn.
const githubToken = "gh" + "p_" + "AbCdEfGhIj0123456789KLMN";
// Key agent của repo này (`nk:<id>:<64 hex>`, xem docs/agent-api.md) —
// phần hex sinh bằng repeat để không có 64 hex liền mạch trong nguồn test.
const agentKey = ["nk", "alice", "0123456789abcdef".repeat(4)].join(":");

describe("scanContent", () => {
  it("flags anthropic api keys", () => {
    expect(scanContent("a.ts", `const k = "${anthropicKey}"`)).toHaveLength(1);
  });
  it("flags aws access keys", () => {
    expect(scanContent("a.ts", awsKey)).toHaveLength(1);
  });
  it("flags private key blocks", () => {
    expect(scanContent("k.pem", pemHeader)).toHaveLength(1);
  });
  it("ignores clean content", () => {
    expect(scanContent("a.ts", 'const url = "http://localhost:3000"')).toHaveLength(0);
  });
  it("không còn allowlist .env.example — secret trong đó vẫn bị flag", () => {
    expect(scanContent(".env.example", `ANTHROPIC_API_KEY=${anthropicKey}`)).toHaveLength(1);
  });
  it("flags openai-style keys containing underscores and hyphens", () => {
    expect(scanContent("a.ts", `const k = "${openaiKey}"`)).toHaveLength(1);
  });
  it("flags github personal access tokens (ghp_/gho_/...)", () => {
    const findings = scanContent("a.ts", `const t = "${githubToken}"`);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.pattern).toBe("github-token");
  });
  it("flags notion-test agent keys nk:<id>:<64 hex>", () => {
    const findings = scanContent(".mcp.json", `"NOTION_AGENT_KEY": "${agentKey}"`);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.pattern).toBe("agent-key");
    // Id có dấu chấm/gạch (user.id của better-auth) vẫn khớp.
    expect(scanContent("a.env", "NOTION_AGENT_KEY=" + ["nk", "u.id-x_1", "f".repeat(64)].join(":"))).toHaveLength(1);
  });
  it("ignores agent-key look-alikes: short hex, non-hex, missing id", () => {
    expect(scanContent("a.ts", ["nk", "alice", "0123abcd".repeat(4)].join(":"))).toHaveLength(0);
    expect(scanContent("a.ts", ["nk", "alice", "g".repeat(64)].join(":"))).toHaveLength(0);
    expect(scanContent("a.ts", ["nk", "", "0123456789abcdef".repeat(4)].join(":"))).toHaveLength(0);
    // Dạng ví dụ trong docs (`nk:<user>:<hex>`, `nk:…`) không phải key.
    expect(scanContent("docs/x.md", "key dạng `nk:<user>:<hex>` hoặc `nk:…`")).toHaveLength(0);
  });
  it("flags connection strings with embedded real-looking passwords", () => {
    // Nối chuỗi để raw text file này không chứa `user:pass@` liền mạch
    const findings = scanContent(
      "config.ts",
      'const db = "postgresql://admin:' + realLookingPw + '@db.example.com:5432/app"',
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.pattern).toBe("url-credentials");
  });
  it("ignores known dev placeholder passwords in connection strings", () => {
    expect(scanContent("ci.yml", "redis://user:ci-secret@localhost:6379")).toHaveLength(0);
    expect(scanContent("docs/x.md", "postgres://app:change-me@localhost:5432/app")).toHaveLength(
      0,
    );
  });
});
