import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { defaultDeps } from "./sensors/e2e.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const md = readFileSync(path.join(root, "docs/agent/review-scenarios.md"), "utf8");
const ID_MD = /^\| (S\d{2,}) \|/gm;
const ID_FILE = /^(S\d{2,})\.spec\.ts$/;

/** contracts/behaviour.md §2 — no scenario on paper only, no test nobody can name. */
describe("review-scenarios.md ⇔ e2e/S*.spec.ts", () => {
  const trongMd = [...md.matchAll(ID_MD)].map((m) => m[1]);
  const trongFs = readdirSync(path.join(root, "e2e")).map((f) => ID_FILE.exec(f)?.[1]).filter((x): x is string => x !== undefined);

  it("md has at least one scenario and no duplicate id", () => {
    expect(trongMd.length).toBeGreaterThan(0);
    expect(new Set(trongMd).size).toBe(trongMd.length);
  });

  it("every id in md has a spec file and every spec file has a row in md", () => {
    expect([...trongFs].sort()).toEqual([...trongMd].sort());
  });

  it("every row carries a driver (web|bot) and a non-empty areas cell", () => {
    for (const line of md.split("\n").filter((l) => /^\| S\d{2,} \|/.test(l))) {
      const cells = line.split("|").map((c) => c.trim());
      // | id | title | label | areas | driver |
      expect(cells[4], line).not.toBe("");
      expect(["web", "bot"], line).toContain(cells[5]);
    }
  });

  it("each spec file's first test title starts with its id (the e2e sensor reports that title)", () => {
    for (const id of trongFs) {
      const src = readFileSync(path.join(root, "e2e", `${id}.spec.ts`), "utf8");
      expect(src, id).toMatch(new RegExp(`test\\(\\s*['"\`]${id} `));
    }
  });

  // Every other test above (and every e2e.test.ts test) injects a fake
  // listSpecIds — this is the only test exercising the REAL implementation
  // the sensor actually uses in CI, closing the third leg of md ⇔ e2e/ ⇔ deps.
  it("defaultDeps.listSpecIds (the real e2e sensor dependency) returns exactly the md ids", () => {
    expect(defaultDeps.listSpecIds(root)).toEqual([...trongMd].sort());
  });
});
