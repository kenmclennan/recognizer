import { describe, expect, it } from "vitest";
import { Instant } from "../../src/domain/run/instant.value-object.js";

describe("Instant", () => {
  it.each([
    [0, "1970-01-01T00:00:00.000Z"],
    [-1, "1969-12-31T23:59:59.999Z"],
    [951_782_400_000, "2000-02-29T00:00:00.000Z"],
    [1_767_225_600_123, "2026-01-01T00:00:00.123Z"],
    [253_402_300_799_999, "9999-12-31T23:59:59.999Z"],
    [253_402_300_800_000, "+010000-01-01T00:00:00.000Z"],
    [-62_198_755_200_000, "-000001-01-01T00:00:00.000Z"],
  ])("writes %d as %s", (epochMs, text) => {
    expect(Instant.at(epochMs).iso()).toBe(text);
  });

  it("refuses a time that is not a number", () => {
    expect(() => Instant.at(Number.NaN)).toThrow(RangeError);
  });
});
