import { describe, expect, it } from "vitest";
import { parseSettings } from "../src/settings.js";
import { unmeasuredPartsOf } from "../src/unmeasured.js";

const DUPLICATION = {
  part: "duplication",
  reason: "switched off by the duplication setting",
};
const COMPLEXITY = {
  part: "complexity",
  reason: "switched off by the warnings.complexity setting",
};

function settingsOf(given: Record<string, unknown>) {
  return parseSettings(JSON.stringify(given)).structure;
}

describe("unmeasuredPartsOf", () => {
  it("lists duplication when it is switched off", () => {
    expect(unmeasuredPartsOf(settingsOf({ duplication: false }))).toEqual([
      DUPLICATION,
    ]);
  });

  it("lists complexity when its warning is off", () => {
    expect(
      unmeasuredPartsOf(settingsOf({ warnings: { complexity: false } })),
    ).toEqual([COMPLEXITY]);
  });

  it("lists both", () => {
    expect(
      unmeasuredPartsOf(
        settingsOf({ duplication: false, warnings: { complexity: false } }),
      ),
    ).toEqual([DUPLICATION, COMPLEXITY]);
  });

  it("lists nothing for the default settings", () => {
    expect(unmeasuredPartsOf(settingsOf({}))).toEqual([]);
  });
});
