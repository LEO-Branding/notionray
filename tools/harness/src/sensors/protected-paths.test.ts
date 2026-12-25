import { readFile } from "node:fs/promises";
// Deep import có chủ đích: ajv 8.20.0 chưa có exports map nên subpath "ajv/2020" không tồn tại.
import Ajv2020Module from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";
import { matchProtected } from "./protected-paths.js";

// Interop CJS↔ESM (NodeNext): tsc thấy namespace CJS, Vitest thấy function/class — cả hai
// đều có `.default` trỏ về export chính (dist gán module.exports = X; exports.default = X).
const Ajv2020 = Ajv2020Module.default;
const addFormats = addFormatsModule.default;

const patterns = ["packages/auth/**", ".env.example"];

describe("matchProtected", () => {
  it("matches nested files under a glob", () => {
    expect(matchProtected(["packages/auth/src/auth.ts"], patterns)).toEqual([
      "packages/auth/src/auth.ts",
    ]);
  });
  it("matches exact file", () => {
    expect(matchProtected([".env.example"], patterns)).toEqual([".env.example"]);
  });
  it("returns empty for unrelated files", () => {
    expect(matchProtected(["apps/web/page.tsx"], patterns)).toEqual([]);
  });
  it("matches nested files via a mid-pattern globstar", () => {
    expect(matchProtected(["apps/web/.env.example"], ["**/.env.example"])).toEqual([
      "apps/web/.env.example",
    ]);
  });
  it("rules của repo phủ persistence, workflows, harness, scripts, tools/build, package.json, tsconfig*, vite.config", async () => {
    const rules = JSON.parse(
      await readFile(new URL("../../rules/protected-paths.json", import.meta.url), "utf8"),
    ) as { patterns: string[] };
    expect(
      matchProtected(
        [
          "src/persistence/storage.ts",
          ".github/workflows/verify.yml",
          "tools/harness/src/cli.ts",
          "scripts/deploy.sh",
          "tools/build/generate-version.ts",
          "package.json",
          "tsconfig.harness.json",
          "vite.config.ts",
          ".oxlintrc.json",
          "package-lock.json",
          // `server/` là workspace thứ hai có lockfile riêng (`npm ci --prefix
          // server` trên CI và VPS) — cùng bề mặt supply-chain như lockfile gốc.
          "server/package-lock.json",
          "src/App.tsx",
          "docs/tsconfig.fake.json",
          ".github/CODEOWNERS",
          "tools/brand/x.svg",
          // Chỉ HAI workspace có lockfile; một lockfile lạc ở chỗ khác không
          // phải protected (không có `**/package-lock.json`).
          "docs/package-lock.json",
        ],
        rules.patterns,
      ),
    ).toEqual([
      "src/persistence/storage.ts",
      ".github/workflows/verify.yml",
      "tools/harness/src/cli.ts",
      "scripts/deploy.sh",
      "tools/build/generate-version.ts",
      "package.json",
      "tsconfig.harness.json",
      "vite.config.ts",
      ".oxlintrc.json",
      "package-lock.json",
      "server/package-lock.json",
      ".github/CODEOWNERS",
      "tools/brand/x.svg",
    ]);
  });
  it("rules protect the manifests, lockfiles and tsconfigs of the nested packages", async () => {
    const rules = JSON.parse(
      await readFile(new URL("../../rules/protected-paths.json", import.meta.url), "utf8"),
    ) as { patterns: string[] };
    // Patterns are anchored at the repo root, so `package.json` alone does not cover these.
    const nested = [
      "server/package.json",
      "server/package-lock.json",
      "server/tsconfig.json",
      "server/tsconfig.build.json",
      "mcp/package.json",
      "mcp/package-lock.json",
      "mcp/tsconfig.json",
      "mcp/tsconfig.build.json",
      "mobile/package.json",
      "mobile/package-lock.json",
    ];
    expect(matchProtected(nested, rules.patterns)).toEqual(nested);
  });
  it("rules file hợp lệ với protected-paths.schema.json vendored (§6a)", async () => {
    const schema = JSON.parse(
      await readFile(new URL("../../spec/protected-paths.schema.json", import.meta.url), "utf8"),
    );
    const rules = JSON.parse(
      await readFile(new URL("../../rules/protected-paths.json", import.meta.url), "utf8"),
    );
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const validate = ajv.compile(schema);
    expect(validate(rules), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });
});
