import type { Sensor, SensorCategory } from "./types.js";

/** Cắt bớt output dài (giữ ĐUÔI — lỗi thường nằm cuối) để details không phình report. */
export function truncateDetails(output: string, max = 4000): string {
  return output.length > max ? `…(truncated) ${output.slice(-max)}` : output;
}

export function commandSensor(
  name: string,
  category: SensorCategory,
  cmd: string,
  args: string[],
  opts?: { timeoutMs?: number },
): Sensor {
  return {
    name,
    category,
    async run(ctx) {
      const res = await ctx.runCommand(cmd, args, opts);
      if (res.exitCode === 0) {
        return { status: "pass", summary: `${cmd} ${args.join(" ")} ok` };
      }
      return {
        status: "fail",
        summary: `${cmd} ${args.join(" ")} exited ${res.exitCode}`,
        details: truncateDetails([res.stdout, res.stderr].filter(Boolean).join("\n")),
      };
    },
  };
}
