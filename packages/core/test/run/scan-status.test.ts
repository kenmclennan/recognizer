import { describe, expect, it } from "vitest";
import { type ActiveScanStatus, ScanInProgress } from "../../src/index.js";

const running: ActiveScanStatus = {
  running: true,
  phase: "running",
  sensors: [],
  describe: false,
  startedBy: "cli",
};

describe("a scan in progress", () => {
  it("reason_is_the_stated_refusal", () => {
    expect(
      new ScanInProgress({ ...running, refusal: "busy" }).refusalReason(),
    ).toBe("busy");
  });

  it("reason_falls_back_when_there_is_no_refusal", () => {
    expect(new ScanInProgress(running).refusalReason()).toBe(
      "a scan is already running",
    );
  });

  it("reason_keeps_an_empty_refusal", () => {
    expect(
      new ScanInProgress({ ...running, refusal: "" }).refusalReason(),
    ).toBe("");
  });
});
