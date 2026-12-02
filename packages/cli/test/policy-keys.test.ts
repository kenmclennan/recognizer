import { KeyLookup, KeySchemas, POLICY_KEYS } from "@recognizer/core";
import { describe, expect, it } from "vitest";

describe("the policy keys", () => {
  it("publish without two keys colliding", () => {
    expect(() => KeySchemas.of([POLICY_KEYS]).publish("policy")).not.toThrow();
  });

  it("has entry, forbid and ignore and no retired key", () => {
    const names = POLICY_KEYS.keys.map((key) => key.key);

    expect(names).toEqual(["entry", "forbid", "ignore"]);
    expect(names.join(" ")).not.toMatch(/components|levels|uses|foreign/);
    expect(POLICY_KEYS.sections).toEqual([]);
  });

  it("does not offer foreign as a key", () => {
    const published = KeySchemas.of([POLICY_KEYS]).publish("policy");

    expect(
      "found" in KeyLookup.of(published).findKey(["foreign", "http"]),
    ).toBe(false);
  });
});
