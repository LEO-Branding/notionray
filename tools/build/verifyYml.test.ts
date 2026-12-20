import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buocCuaJob } from "./buocWorkflow.js";

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const verifyYml = readFileSync(path.join(goc, ".github/workflows/verify.yml"), "utf8");

describe("buocCuaJob", () => {
  const yml = [
    "jobs:",
    "  a:",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "        with: { fetch-depth: 0 }",
    '      - name: "Build it"',
    "        run: npm run build",
    "      - run: |",
    "          echo mot",
    "          echo hai",
    "  b:",
    "    steps:",
    "      - run: npm ci",
    "",
  ].join("\n");

  it("đặt tên bước theo name, rồi uses/run, rồi dòng đầu của khối", () => {
    const buoc = buocCuaJob(yml, "a");
    expect(buoc.map((b) => b.ten)).toEqual(["uses: actions/checkout@v4", "Build it", "run: echo mot"]);
    expect(buoc.map((b) => b.viTri)).toEqual([0, 1, 2]);
    expect(buoc[0].khoi).toContain("with:");
  });

  it("dừng ở job kế tiếp", () => {
    expect(buocCuaJob(yml, "b").map((b) => b.ten)).toEqual(["run: npm ci"]);
  });

  it("ném khi không có job", () => {
    expect(() => buocCuaJob(yml, "c")).toThrow();
  });
});

describe("verify.yml dùng chung hai repo", () => {
  const buoc = buocCuaJob(verifyYml, "verify");
  const theoTen = (ten: string) => {
    const b = buoc.find((x) => x.ten === ten);
    if (!b) throw new Error("thiếu bước " + ten);
    return b;
  };

  it("on: có workflow_dispatch cạnh pull_request", () => {
    const dong = verifyYml.split("\n");
    const dau = dong.findIndex((l) => l === "on:");
    expect(dau).toBeGreaterThanOrEqual(0);
    let cuoi = dau + 1;
    while (cuoi < dong.length && (dong[cuoi] === "" || /^\s/.test(dong[cuoi]))) cuoi++;
    const khoi = dong.slice(dau, cuoi);
    expect(khoi.some((l) => /^ {2}workflow_dispatch:/.test(l))).toBe(true);
    expect(khoi.some((l) => /^ {2}pull_request:/.test(l))).toBe(true);
  });

  it("job verify không nhắc plugin đăng nhập riêng ngoài comment", () => {
    const dong = verifyYml.split("\n");
    const dau = dong.findIndex((l) => l === "  verify:");
    const cuoi = dong.findIndex((l, i) => i > dau && /^ {2}\S/.test(l));
    const loi = dong
      .slice(dau, cuoi)
      .filter((l) => !/^\s*#/.test(l))
      .filter((l) => /NOTIONRAY_PLUGINS|\bSSO_|E2E_SSO_/.test(l));
    expect(loi).toEqual([]);
  });

  it("cùng một DB e2e cho seed, server và harness", () => {
    const dbCua = (ten: string, khoa: string) => {
      const m = new RegExp("^ +" + khoa + ": (\\S+)$", "m").exec(theoTen(ten).khoi);
      return m?.[1];
    };
    const x = dbCua("Harness verify", "E2E_DATABASE_URL");
    expect(x).toBeTruthy();
    expect(theoTen("Harness verify").khoi).toMatch(/E2E_REQUIRED: "1"/);
    expect(dbCua("Seed the database (server stopped)", "DATABASE_URL")).toBe(x);
    expect(dbCua("Start server and frontend", "DATABASE_URL")).toBe(x);
  });

  it("Start server and frontend nạp env bổ sung trước khi chạy server", () => {
    const { khoi } = theoTen("Start server and frontend");
    const nap = khoi.indexOf('"$RUNNER_TEMP/server-extra.env"');
    expect(nap).toBeGreaterThanOrEqual(0);
    expect(nap).toBeLessThan(khoi.indexOf("node server/dist/index.js"));
  });

  it("shellcheck quét cả điểm móc .github/*.sh", () => {
    expect(theoTen("shellcheck scripts").khoi).toContain("'.github/*.sh'");
  });
});
