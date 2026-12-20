import type { Sensor, SensorContext, SensorOutcome, SensorResult } from "./types.js";

/**
 * Runs ONE sensor, times it, and turns a thrown error into a `fail` result
 * instead of crashing `verify` — harness-spec §3 requires verification-report.json
 * to ALWAYS be written, even when a sensor itself has a bug.
 */
export async function chayMotSensor(s: Sensor, ctx: SensorContext): Promise<SensorResult> {
  const start = performance.now();
  process.stdout.write(`> ${s.name}... `);
  let outcome: SensorOutcome;
  try {
    outcome = await s.run(ctx);
  } catch (err) {
    outcome = {
      status: "fail",
      summary: `sensor ném lỗi: ${err instanceof Error ? err.message : String(err)}`,
      details: err instanceof Error ? err.stack : undefined,
    };
  }
  const durationMs = Math.round(performance.now() - start);
  console.log(`${outcome.status} (${durationMs}ms) - ${outcome.summary}`);
  return { name: s.name, category: s.category, ...outcome, durationMs };
}
