import { spawnSync } from "node:child_process";
import type { ProcessStarts } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { ProcessStartsAdapter } from "../../src/adapters/plugins/process-starts-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { FakeProcessStarts } from "../support/index.js";

const DAY = 24 * 60 * 60 * 1000;

function suite(
  title: string,
  make: () => { starts: ProcessStarts; running: number; finished: number },
): void {
  describe(title, () => {
    it("the test's own pid started and a finished child is gone", () => {
      const { starts, running, finished } = make();
      const own = starts.startOf(running);

      expect(own.kind).toBe("started");

      if (own.kind === "started") {
        expect(Math.abs(Date.now() - own.atMs)).toBeLessThan(DAY);
      }

      expect(starts.startOf(finished)).toEqual({ kind: "gone" });
    });
  });
}

suite("ProcessStarts contract (fake)", () => {
  const starts = new FakeProcessStarts();

  starts.started(100, Date.now());
  starts.started(200, Date.now());
  starts.ended(200);

  return { starts, running: 100, finished: 200 };
});

suite("ProcessStartsAdapter over real processes", () => ({
  starts: new ProcessStartsAdapter(nodeIo()),
  running: process.pid,
  finished: spawnSync(process.execPath, ["-e", ""]).pid,
}));
