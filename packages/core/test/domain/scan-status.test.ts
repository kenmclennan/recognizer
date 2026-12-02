import { describe, expect, it } from "vitest";
import { type ActiveScanStatus, scanRefusalReason } from "../../src/index.js";

const running: ActiveScanStatus = {
  running: true,
  phase: "running",
  sensors: [],
  describe: false,
  startedBy: "cli",
};

describe("scanRefusalReason", () => {
  it("reason_is_the_stated_refusal", () => {
    expect(scanRefusalReason({ ...running, refusal: "busy" })).toBe("busy");
  });

  it("reason_falls_back_when_there_is_no_refusal", () => {
    expect(scanRefusalReason(running)).toBe("a scan is already running");
  });

  it("reason_keeps_an_empty_refusal", () => {
    expect(scanRefusalReason({ ...running, refusal: "" })).toBe("");
  });
});
