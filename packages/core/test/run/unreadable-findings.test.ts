import { describe, expect, it } from "vitest";
import { unreadableFindingsOf } from "../../src/domain/run/unreadable-findings.js";

describe("the unreadable findings judgement", () => {
  it("names every invalid file, structure included, and leaves a read one out", () => {
    const names = unreadableFindingsOf([
      { name: "tally", status: "invalid" },
      { name: "margin", status: "read" },
      { name: "structure", status: "invalid" },
    ]);

    expect([...names]).toEqual(["tally", "structure"]);
  });

  it("is empty for no files", () => {
    expect(unreadableFindingsOf([]).size).toBe(0);
  });
});
