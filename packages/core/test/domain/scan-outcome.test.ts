import { describe, expect, it } from "vitest";
import {
  exitOf,
  InvalidRequest,
  LOCK_REFUSED_EXIT,
  outcomeOfError,
  REFUSED_RUN_EXIT,
  STOPPED_RUN_EXIT,
} from "../../src/index.js";

describe("scan outcome", () => {
  it("exitOf: maps every outcome to its code", () => {
    expect(exitOf({ status: "finished" })).toEqual({ code: 0 });
    expect(exitOf({ status: "failed", reason: "phases" })).toEqual({ code: 1 });
    expect(exitOf({ status: "refused", reason: "lock" })).toEqual({
      code: LOCK_REFUSED_EXIT,
    });
    expect(LOCK_REFUSED_EXIT).toBe(3);
    expect(
      exitOf({ status: "refused", reason: "preflight", gaps: [] }),
    ).toEqual({ code: REFUSED_RUN_EXIT });
    expect(REFUSED_RUN_EXIT).toBe(4);
    expect(exitOf({ status: "stopped" })).toEqual({ code: STOPPED_RUN_EXIT });
    expect(STOPPED_RUN_EXIT).toBe(143);
  });

  it("exitOf: carries invalid messages", () => {
    expect(
      exitOf({
        status: "failed",
        reason: "invalid-request",
        messages: ["bad request"],
      }),
    ).toEqual({ invalid: ["bad request"] });
  });

  it("exitOf: carries the crash object itself", () => {
    const error = new Error("boom");
    const exit = exitOf({ status: "failed", reason: "crashed", error });

    expect("crashed" in exit && exit.crashed).toBe(error);
  });

  it('exitOf: a crash with no error is Error("scan crashed")', () => {
    const exit = exitOf({
      status: "failed",
      reason: "crashed",
      error: undefined,
    });

    expect("crashed" in exit && exit.crashed).toBeInstanceOf(Error);
    expect("crashed" in exit && (exit.crashed as Error).message).toBe(
      "scan crashed",
    );
  });

  it("outcomeOfError: invalid request", () => {
    expect(outcomeOfError(new InvalidRequest(["a", "b"]))).toEqual({
      status: "failed",
      reason: "invalid-request",
      messages: ["a", "b"],
    });
  });

  it("outcomeOfError: any other error is a crash", () => {
    const error = new Error("boom");

    expect(outcomeOfError(error)).toEqual({
      status: "failed",
      reason: "crashed",
      error,
    });
  });

  it("outcomeOfError: a look-alike by name is a crash", () => {
    const lookAlike = Object.assign(new Error("x"), { name: "InvalidRequest" });

    expect(outcomeOfError(lookAlike)).toMatchObject({
      status: "failed",
      reason: "crashed",
    });
  });
});
