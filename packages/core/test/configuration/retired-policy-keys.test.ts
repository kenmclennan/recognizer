import { describe, expect, it } from "vitest";
import { RetiredKeys } from "../../src/index.js";

describe("retiredPolicyKeysIn", () => {
  it("returns the retired keys among those given", () => {
    expect(
      RetiredKeys.standard().policyKeysIn(["levels", "entry", "uses"]),
    ).toEqual(["levels", "uses"]);
  });

  it("returns nothing for no keys", () => {
    expect(RetiredKeys.standard().policyKeysIn([])).toEqual([]);
  });

  it("returns nothing when no key is retired", () => {
    expect(RetiredKeys.standard().policyKeysIn(["entry"])).toEqual([]);
  });
});
