export type { CommandResult, Sensor, SensorContext, SensorOutcome, SensorResult } from "./types.js";
export { commandSensor, truncateDetails } from "./command-sensor.js";
export { SPEC_VERSION, buildReport, renderMarkdown, type VerificationReport } from "./report.js";
export { scanContent, secretScanSensor, type Finding } from "./sensors/secret-scan.js";
export { matchProtected, protectedPathsSensor } from "./sensors/protected-paths.js";
export { migrationCheckSensor, STORAGE_FILE } from "./sensors/migration-check.js";
