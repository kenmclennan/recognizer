import type { RunView } from "@recognizer/core";
import type { ScanRunRecord } from "recognizer";
import { describe, expect, it } from "vitest";
import { caughtUp } from "../../src/rescanner";

describe("caughtUp", () => {
  const scan = {
    run_id: "run-1",
    phase: "failed",
    failure: { sensor: "alpha", suite: null, code: null, reason: "no" },
  } as unknown as ScanRunRecord;

  const view = (id: string, state: string, sensor: string): RunView =>
    ({
      id,
      state,
      plugins: [{ phase: "sense", name: "alpha", state: sensor }],
    }) as unknown as RunView;

  it("is false for the view of another run", () => {
    expect(caughtUp(view("run-0", "finished", "failed"), scan)).toBe(false);
  });

  it("is false while the run is active", () => {
    expect(caughtUp(view("run-1", "running", "failed"), scan)).toBe(false);
  });

  it("is false while the failing sensor has not ended", () => {
    expect(caughtUp(view("run-1", "finished", "running"), scan)).toBe(false);
  });

  it("is true once the failing sensor has ended in an ended run", () => {
    expect(caughtUp(view("run-1", "finished", "failed"), scan)).toBe(true);
  });
});
