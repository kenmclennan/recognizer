import { describe, expect, it } from "vitest";
import { RunVerdict } from "../../src/index.js";

describe("RunVerdict", () => {
  it("result_omits_reason_when_there_is_none", () => {
    const result = RunVerdict.ok().result("x");

    expect(result).toEqual({ name: "x", status: "ok" });
    expect("reason" in result).toBe(false);
  });

  it("result_carries_status_and_reason", () => {
    expect(RunVerdict.warn("w").result("x")).toEqual({
      name: "x",
      status: "warn",
      reason: "w",
    });
    expect(RunVerdict.fail("f").result("y")).toEqual({
      name: "y",
      status: "fail",
      reason: "f",
    });
  });
});
