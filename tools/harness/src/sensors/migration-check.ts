import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { Sensor, SensorContext } from "../types.js";

/** File mang schema version của dữ liệu persist (localStorage). */
export const STORAGE_FILE = "src/persistence/storage.ts";

const VERSION_RE = /export const CURRENT_VERSION\s*=\s*(\d+)/;

/** Đọc CURRENT_VERSION của storage.ts tại một git ref; null nếu file chưa tồn tại ở ref đó. */
async function versionAtRef(ctx: SensorContext, ref: string): Promise<number | null> {
  // `ref` đã qua whitelist BASE_REF_RE ở biên CLI (xem cli.ts) — an toàn với
  // shell:true trên win32. `git show` lỗi ở đây chỉ còn nghĩa "path không có ở
  // ref" (repo mới); ref sai đã làm changedFiles fail-loud trước khi tới sensor.
  const res = await ctx.runCommand("git", ["show", `${ref}:${STORAGE_FILE}`]);
  if (res.exitCode !== 0) return null;
  const m = VERSION_RE.exec(res.stdout);
  return m ? Number(m[1]) : null;
}

/**
 * migration-check (harness-spec §5, bắt buộc L1): notion-test không có DB —
 * "migration" thật của nó là đổi schema dữ liệu localStorage, đánh dấu bằng
 * CURRENT_VERSION trong storage.ts. Version đổi mà không có ghi chú
 * migration/rollback trong commit message VÀ fixture dữ liệu định dạng CŨ là
 * đúng kịch bản đã từng mất dữ liệu người dùng (xem docblock isBlockV1 trong
 * storage.ts) — sensor này chặn nó thành quy trình.
 *
 * Vì sao fixture dò theo version CŨ chứ không phải MỚI: trong code thật,
 * version mới luôn được viết symbolic (`version: CURRENT_VERSION`), không
 * bao giờ hardcode literal — nên dò literal của version mới chắc chắn không
 * khớp. Ngược lại, dữ liệu ĐỊNH DẠNG CŨ dùng làm input cho test đường migrate
 * thì bắt buộc phải hardcode literal (đó chính là điểm của bài test: giả lập
 * dữ liệu người dùng cũ). Literal version cũ tồn tại trong
 * src/persistence/*.test.ts vì vậy là bằng chứng thật có test migrate từ
 * định dạng cũ. Nếu oldVersion không đọc được (file/­repo mới, chưa từng có
 * version trước) thì không có "định dạng cũ" nào để đòi fixture — bỏ điều
 * kiện này, chỉ còn yêu cầu ghi chú migration/rollback.
 */
export function migrationCheckSensor(baseRef?: string): Sensor {
  return {
    name: "migration-check",
    category: "migration-check",
    async run(ctx) {
      const changed = await ctx.changedFiles();
      if (!changed.includes(STORAGE_FILE)) {
        return {
          status: "skipped",
          summary: `${STORAGE_FILE} không đổi — không có migration để kiểm`,
        };
      }

      let newContent: string;
      try {
        newContent = await readFile(path.join(ctx.repoRoot, STORAGE_FILE), "utf8");
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") {
          return {
            status: "fail",
            summary: `${STORAGE_FILE} bị xóa khỏi working tree — mất đường migrate dữ liệu người dùng`,
          };
        }
        throw err;
      }
      const m = VERSION_RE.exec(newContent);
      if (m === null) {
        return {
          status: "fail",
          summary: `Không tìm thấy CURRENT_VERSION trong ${STORAGE_FILE} — sensor mù thì phải fail, không được đoán`,
        };
      }
      const newVersion = Number(m[1]);

      // Không có --base (chạy local): so với HEAD — đúng ngữ nghĩa fallback của
      // changedFiles (diff HEAD + untracked).
      const ref = baseRef ?? "HEAD";
      const oldVersion = await versionAtRef(ctx, ref);
      if (oldVersion === newVersion) {
        return { status: "pass", summary: `CURRENT_VERSION giữ nguyên (${newVersion})` };
      }

      // Version đổi → kiểm 2 điều kiện.
      // (1) Ghi chú migration/rollback trong commit message của khoảng đang xét.
      //     Local không base: lấy commit gần nhất (thay đổi có thể còn chưa commit
      //     — khi đó advisory fail là hành vi đúng: verify local nhắc sớm).
      const logArgs = baseRef ? ["log", `${baseRef}..HEAD`, "--format=%B"] : ["log", "-1", "--format=%B"];
      const log = await ctx.runCommand("git", logArgs);
      if (log.exitCode !== 0) {
        throw new Error(`git ${logArgs.join(" ")} failed (exit ${log.exitCode}): ${log.stderr}`);
      }
      const hasNote = /migration|rollback/i.test(log.stdout);

      // (2) Fixture chứa dữ liệu định dạng CŨ (oldVersion) trong test của tầng
      //     persistence — bằng chứng có test migrate từ định dạng cũ lên mới.
      //     oldVersion === null: file/repo mới, không có "định dạng cũ" nào để
      //     đòi fixture → bỏ điều kiện này.
      let hasFixture = true;
      if (oldVersion !== null) {
        const testDir = path.join(ctx.repoRoot, "src", "persistence");
        const testFiles = (await readdir(testDir)).filter((f) => f.endsWith(".test.ts"));
        const fixtureRe = new RegExp(`version['"]?\\s*[:=]\\s*${oldVersion}\\b`);
        hasFixture = false;
        for (const f of testFiles) {
          if (fixtureRe.test(await readFile(path.join(testDir, f), "utf8"))) {
            hasFixture = true;
            break;
          }
        }
      }

      const missing = [
        ...(hasNote
          ? []
          : ["commit message (base..HEAD) thiếu ghi chú `migration`/`rollback`"]),
        ...(hasFixture
          ? []
          : [
              `không có fixture nào trong src/persistence/*.test.ts chứa dữ liệu version cũ ${oldVersion} — cần input định dạng cũ để test đường migrate`,
            ]),
      ];
      if (missing.length === 0) {
        return {
          status: "pass",
          summary: `CURRENT_VERSION ${oldVersion ?? "(chưa có)"} → ${newVersion}: đủ ghi chú migration + fixture`,
        };
      }
      return {
        status: "fail",
        summary: `CURRENT_VERSION ${oldVersion ?? "(chưa có)"} → ${newVersion} nhưng thiếu điều kiện migration`,
        details: missing.join("\n"),
      };
    },
  };
}
