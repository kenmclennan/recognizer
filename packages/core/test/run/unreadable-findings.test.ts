import { describe, expect, it } from "vitest";
import { UnreadableFindings } from "../../src/domain/run/unreadable-findings.value-object.js";

describe("the unreadable findings judgement", () => {
  it("names every invalid file, structure included, and leaves a read one out", () => {
    const names = UnreadableFindings.of([
      { name: "tally", status: "invalid" },
      { name: "margin", status: "read" },
      { name: "structure", status: "invalid" },
    ]).names();

    expect([...names]).toEqual(["tally", "structure"]);
  });

  it("is empty for no files", () => {
    expect(UnreadableFindings.of([]).names().size).toBe(0);
  });
});
