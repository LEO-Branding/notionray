#!/usr/bin/env node
// Validate một FILE verification-report thật theo schema vendored (harness-spec v1.3 §3).
// Bổ trợ cho unit test (chỉ validate buildReport in-memory): bắt cả drift ở tầng
// cli.ts/writeReport mà unit test không thấy. CI gọi script này sau khi verify sinh report.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Deep import có chủ đích: ajv 8.x chưa có exports map nên subpath "ajv/2020" không tồn tại.
import Ajv2020Module from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";

// Interop CJS↔ESM: dist gán module.exports = X; exports.default = X — lấy .default cho chắc.
const Ajv2020 = Ajv2020Module.default ?? Ajv2020Module;
const addFormats = addFormatsModule.default ?? addFormatsModule;

const reportPath = process.argv[2];
if (!reportPath) {
  console.error("Usage: node tools/harness/scripts/validate-report.mjs <verification-report.json>");
  process.exit(2);
}

// Schema resolve theo vị trí script (import.meta.url), KHÔNG theo cwd.
const schemaPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)), "..", "spec", "verification-report.schema.json",
);

// Fail-loud: file không đọc được / JSON hỏng → exit 1 với message rõ, không nuốt.
let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (err) {
  console.error(`Không đọc/parse được report "${reportPath}": ${err.message}`);
  process.exit(1);
}

let schema;
try {
  schema = JSON.parse(readFileSync(schemaPath, "utf8"));
} catch (err) {
  console.error(`Không đọc/parse được schema "${schemaPath}": ${err.message}`);
  process.exit(1);
}

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);

if (validate(report)) {
  console.log("report hợp lệ với harness-spec v1.3");
  process.exit(0);
}

console.error(JSON.stringify(validate.errors, null, 2));
process.exit(1);
