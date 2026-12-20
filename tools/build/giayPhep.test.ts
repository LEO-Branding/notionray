import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const doc = (p: string): string => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const json = (p: string) => JSON.parse(doc(p)) as { license?: string; packages?: Record<string, { license?: string }> };

describe("giấy phép", () => {
  it("LICENSE gốc là AGPL-3.0", () => {
    const t = doc("LICENSE");
    expect(t).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
    expect(t).toContain("Version 3, 19 November 2007");
  });
  it("app và server khai AGPL-3.0-only, cả trong lockfile", () => {
    for (const p of ["package.json", "server/package.json"]) expect(json(p).license).toBe("AGPL-3.0-only");
    for (const p of ["package-lock.json", "server/package-lock.json"])
      expect(json(p).packages?.[""]?.license).toBe("AGPL-3.0-only");
  });
  it("mcp giữ MIT", () => {
    expect(json("mcp/package.json").license).toBe("MIT");
    expect(doc("mcp/LICENSE").startsWith("MIT License")).toBe(true);
  });
});
