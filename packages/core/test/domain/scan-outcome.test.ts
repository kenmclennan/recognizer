import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  LOCK_REFUSED_EXIT,
  REFUSED_RUN_EXIT,
  ScanOutcomes,
  STOPPED_RUN_EXIT,
} from "../../src/index.js";

describe("scan outcome", () => {
  it("exitOf: maps every outcome to its code", () => {
    expect(ScanOutcomes.of({ status: "finished" }).exit()).toEqual({ code: 0 });
    expect(
      ScanOutcomes.of({ status: "failed", reason: "phases" }).exit(),
    ).toEqual({ code: 1 });
    expect(
      ScanOutcomes.of({ status: "refused", reason: "lock" }).exit(),
    ).toEqual({
      code: LOCK_REFUSED_EXIT,
    });
    expect(LOCK_REFUSED_EXIT).toBe(3);
    expect(
      ScanOutcomes.of({
        status: "refused",
        reason: "preflight",
        gaps: [],
      }).exit(),
    ).toEqual({ code: REFUSED_RUN_EXIT });
    expect(REFUSED_RUN_EXIT).toBe(4);
    expect(ScanOutcomes.of({ status: "stopped" }).exit()).toEqual({
      code: STOPPED_RUN_EXIT,
    });
    expect(STOPPED_RUN_EXIT).toBe(143);
  });

  it("exitOf: carries invalid messages", () => {
    expect(
      ScanOutcomes.of({
        status: "failed",
        reason: "invalid-request",
        messages: ["bad request"],
      }).exit(),
    ).toEqual({ invalid: ["bad request"] });
  });

  it("exitOf: carries the crash object itself", () => {
    const error = new Error("boom");
    const exit = ScanOutcomes.of({
      status: "failed",
      reason: "crashed",
      error,
    }).exit();

    expect("crashed" in exit && exit.crashed).toBe(error);
  });

  it('exitOf: a crash with no error is Error("scan crashed")', () => {
    const exit = ScanOutcomes.of({
      status: "failed",
      reason: "crashed",
      error: undefined,
    }).exit();

    expect("crashed" in exit && exit.crashed).toBeInstanceOf(Error);
    expect("crashed" in exit && (exit.crashed as Error).message).toBe(
      "scan crashed",
    );
  });

  it("outcomeOfError: invalid request", () => {
    expect(
      ScanOutcomes.ofError(new InvalidRequest(["a", "b"])).outcome,
    ).toEqual({
      status: "failed",
      reason: "invalid-request",
      messages: ["a", "b"],
    });
  });

  it("outcomeOfError: any other error is a crash", () => {
    const error = new Error("boom");

    expect(ScanOutcomes.ofError(error).outcome).toEqual({
      status: "failed",
      reason: "crashed",
      error,
    });
  });

  it("outcomeOfError: a look-alike by name is a crash", () => {
    const lookAlike = Object.assign(new Error("x"), { name: "InvalidRequest" });

    expect(ScanOutcomes.ofError(lookAlike).outcome).toMatchObject({
      status: "failed",
      reason: "crashed",
    });
  });
});
