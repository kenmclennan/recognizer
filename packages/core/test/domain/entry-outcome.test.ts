import { describe, expect, it } from "vitest";
import { EntryOutcome, type EntryRead } from "../../src/index.js";

const ok: EntryRead = { name: "a", outcome: "ok" };
const failed: EntryRead = { name: "b", outcome: "failed", reason: "boom" };
const stopped: EntryRead = { name: "c", outcome: "stopped" };
const failedLater: EntryRead = { name: "d", outcome: "failed" };

describe("EntryOutcome", () => {
  it("ok_and_failed_read_the_outcome", () => {
    expect(new EntryOutcome(ok).ok).toBe(true);
    expect(new EntryOutcome(ok).failed).toBe(false);
    expect(new EntryOutcome(failed).ok).toBe(false);
    expect(new EntryOutcome(failed).failed).toBe(true);
    expect(new EntryOutcome(stopped).ok).toBe(false);
    expect(new EntryOutcome(stopped).failed).toBe(false);
  });

  it("word_is_ran_for_ok_and_the_outcome_otherwise", () => {
    expect(new EntryOutcome(ok).word()).toBe("ran");
    expect(new EntryOutcome(failed).word()).toBe("failed");
    expect(new EntryOutcome(stopped).word()).toBe("stopped");
  });

  it("reason_keeps_an_empty_string_and_falls_back_only_on_undefined", () => {
    expect(new EntryOutcome({ ...failed, reason: "" }).reason("x")).toBe("");
    expect(new EntryOutcome(failed).reason("x")).toBe("boom");
    expect(new EntryOutcome(failedLater).reason("x")).toBe("x");
  });

  it("event_omits_an_undefined_reason_and_diagnosis", () => {
    const diagnosis = { code: "c", line: "l" };

    expect(new EntryOutcome(ok).event()).toStrictEqual({
      name: "a",
      outcome: "ok",
    });
    expect(new EntryOutcome({ ...failed, diagnosis }).event()).toStrictEqual({
      name: "b",
      outcome: "failed",
      reason: "boom",
      diagnosis,
    });
  });

  it("first_failed_skips_ok_and_stopped_entries_and_keeps_order", () => {
    const entries = [ok, failed, stopped, failedLater];
    const first = EntryOutcome.firstFailed(entries);

    expect(first).toBe(failed);
    expect(EntryOutcome.firstFailed([ok, stopped, failedLater])).toBe(
      failedLater,
    );
  });

  it("first_failed_is_undefined_when_none_failed", () => {
    expect(EntryOutcome.firstFailed([ok, stopped])).toBeUndefined();
    expect(EntryOutcome.firstFailed([])).toBeUndefined();
  });

  it("failure_names_the_first_failed_entry_or_scan", () => {
    const diagnosis = { code: "c1", line: "l", suite: "s1" };
    const withDiagnosis = { ...failed, diagnosis };

    expect(EntryOutcome.failureOf(withDiagnosis, true, 1)).toStrictEqual({
      sensor: "scan",
      suite: "s1",
      code: "c1",
      reason: "boom",
    });
    expect(EntryOutcome.failureOf(withDiagnosis, false, 1).sensor).toBe("b");
    expect(EntryOutcome.failureOf(failed, false, 1)).toStrictEqual({
      sensor: "b",
      suite: null,
      code: null,
      reason: "boom",
    });
    expect(EntryOutcome.failureOf(undefined, false, 1)).toStrictEqual({
      sensor: "scan",
      suite: null,
      code: null,
      reason: "recognizer scan exited 1",
    });
  });
});
