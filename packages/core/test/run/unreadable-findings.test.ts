import { describe, expect, it } from "vitest";
import { unreadableFindingsOf } from "../../src/domain/run/unreadable-findings.js";

describe("the unreadable findings judgement", () => {
  it("names an invalid file, leaves a read one out and never names structure", () => {
    const names = unreadableFindingsOf([
      { name: "tally", status: "invalid" },
      { name: "margin", status: "read" },
      { name: "structure", status: "invalid" },
    ]);

    expect([...names]).toEqual(["tally"]);
  });

  it("is empty for no files", () => {
    expect(unreadableFindingsOf([]).size).toBe(0);
  });
});
