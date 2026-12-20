import { describe, expect, it } from "vitest";
import { envChoTaoKey, keyTuStdout } from "../../e2e/lib/keyCli.js";

describe("envChoTaoKey", () => {
  it("đặt DATABASE_URL từ E2E_DATABASE_URL mà không sửa env vào", () => {
    const vao = { E2E_DATABASE_URL: "postgres://e2e", DATABASE_URL: "postgres://khac", A: "1" };
    const ra = envChoTaoKey(vao);
    expect(ra.DATABASE_URL).toBe("postgres://e2e");
    expect(ra.A).toBe("1");
    expect(vao.DATABASE_URL).toBe("postgres://khac");
  });

  it("ném khi thiếu hoặc rỗng E2E_DATABASE_URL", () => {
    expect(() => envChoTaoKey({ DATABASE_URL: "x" })).toThrow(/E2E_DATABASE_URL/);
    expect(() => envChoTaoKey({ E2E_DATABASE_URL: "" })).toThrow(/E2E_DATABASE_URL/);
  });
});

describe("keyTuStdout", () => {
  const hex = "a".repeat(64);

  it("trả key đã trim", () => {
    expect(keyTuStdout("nk:u-1:" + hex + "\n", "u-1")).toBe("nk:u-1:" + hex);
  });

  it("ném khi sub khác", () => {
    expect(() => keyTuStdout("nk:u-1:" + hex, "u-2")).toThrow(/u-2/);
  });

  it("ném khi hex thiếu, hex hoa, hoặc có dòng thừa", () => {
    expect(() => keyTuStdout("nk:u-1:" + "a".repeat(63), "u-1")).toThrow();
    expect(() => keyTuStdout("nk:u-1:" + "A".repeat(64), "u-1")).toThrow();
    expect(() => keyTuStdout("rác\nnk:u-1:" + hex, "u-1")).toThrow();
  });

  it("escape sub khi dựng regex", () => {
    expect(() => keyTuStdout("nk:aXb:" + hex, "a.b")).toThrow();
  });
});
