import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { ProcessStartsAdapter } from "../../src/adapters/plugins/process-starts-adapter.js";
import { nodeIo } from "../../src/cli.js";

describe("ProcessStartsAdapter over real processes", () => {
  it("the test's own pid started and a finished child is gone", () => {
    const adapter = new ProcessStartsAdapter(nodeIo());
    const own = adapter.startOf(process.pid);
    const day = 24 * 60 * 60 * 1000;

    expect(own.kind).toBe("started");

    if (own.kind === "started") {
      expect(Math.abs(Date.now() - own.atMs)).toBeLessThan(day);
    }

    const finished = spawnSync(process.execPath, ["-e", ""]).pid;

    expect(adapter.startOf(finished)).toEqual({ kind: "gone" });
  });
});
