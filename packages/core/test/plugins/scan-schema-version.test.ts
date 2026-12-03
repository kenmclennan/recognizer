import { describe, expect, it } from "vitest";
import { ScanSchemaVersion } from "../../src/domain/plugins/scan-schema-version.value-object.js";

describe("ScanSchemaVersion.refuses", () => {
  it.each([
    ["the current version", 7, 7, [], false],
    ["one above current", 8, 7, [], true],
    ["equal to a break", 5, 7, [5], false],
    ["one below a break", 4, 7, [5], true],
    ["older with no break in range", 6, 7, [], false],
  ] as const)("%s", (_name, found, current, breaks, expected) => {
    expect(new ScanSchemaVersion(current, breaks).refuses(found)).toBe(
      expected,
    );
  });
});
