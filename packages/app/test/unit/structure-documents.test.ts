import { describe, expect, it } from "vitest";
import { fixturePolicy, structureDocument } from "../fixtures";

describe("stored structure documents", () => {
  it("a stored document exists for every key", () => {
    const document = structureDocument("check", fixturePolicy("check"));

    expect(document.sensor.name).toBe("structure");
    expect(document.findings.length).toBeGreaterThan(0);
  });

  it("a key with no stored document is refused naming the key", () => {
    expect(() =>
      structureDocument("check", "layers:\n  - no-test-uses-this-policy\n"),
    ).toThrow(/no stored structure document for key [0-9a-f]{64}/);
  });
});
