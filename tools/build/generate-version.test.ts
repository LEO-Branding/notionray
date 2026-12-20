import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildVersionJson, generateVersion, normalizeSha } from "./generate-version.js";

afterEach(() => vi.unstubAllEnvs());

describe("normalizeSha", () => {
  it("cắt sha đầy đủ về 12 ký tự thường", () => {
    expect(normalizeSha("ABCDEF0123456789abcdef0123456789abcdef01")).toBe("abcdef012345");
  });
  it("chấp nhận đúng 12 ký tự hex", () => {
    expect(normalizeSha("abcdef012345")).toBe("abcdef012345");
  });
  it("ném lỗi khi sha rỗng hoặc không phải hex", () => {
    expect(() => normalizeSha(undefined)).toThrow(/sha không hợp lệ/);
    expect(() => normalizeSha("xyz")).toThrow(/sha không hợp lệ/);
  });
});

describe("buildVersionJson", () => {
  it("đúng shape harness-spec: status ok + sha + version + builtAt ISO", () => {
    const out = buildVersionJson("abcdef012345", "0.1.0", new Date("2026-07-29T00:00:00Z"));
    expect(out).toEqual({
      status: "ok",
      sha: "abcdef012345",
      version: "0.1.0",
      builtAt: "2026-07-29T00:00:00.000Z",
    });
  });
});

describe("generateVersion", () => {
  async function tempRepo(): Promise<string> {
    const root = await mkdtemp(path.join(tmpdir(), "genver-"));
    await writeFile(path.join(root, "package.json"), JSON.stringify({ version: "9.9.9" }));
    return root;
  }

  it("ưu tiên env GIT_SHA (không gọi git — temp dir không phải repo)", async () => {
    const root = await tempRepo();
    await mkdir(path.join(root, "dist"));
    vi.stubEnv("GIT_SHA", "ABCDEF0123456789abcdef0123456789abcdef01");
    const out = await generateVersion(root);
    const json = JSON.parse(await readFile(out, "utf8"));
    expect(json.sha).toBe("abcdef012345");
    expect(json.version).toBe("9.9.9");
    expect(json.status).toBe("ok");
  });

  it("fail rõ ràng khi dist/ chưa tồn tại", async () => {
    const root = await tempRepo();
    vi.stubEnv("GIT_SHA", "abcdef012345");
    await expect(generateVersion(root)).rejects.toThrow(/dist\/ chưa tồn tại/);
  });
});
