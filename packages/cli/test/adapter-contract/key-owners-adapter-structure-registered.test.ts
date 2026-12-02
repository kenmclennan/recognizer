import { CORE_KEYS, publish } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { KeyOwnersAdapter } from "../../src/adapters/plugins/key-owners-adapter.js";
import { exampleManifest } from "../installed-read.js";
import { registeredPlugins } from "../registered-plugins.js";
import { fakeIo } from "../scan-helpers.js";

const OFFICIAL = [
  { kind: "sensor" as const, name: "crap" },
  { kind: "sensor" as const, name: "mutation" },
];

function structureManifest() {
  const mutation = exampleManifest("mutation");

  return {
    ...mutation,
    name: "structure",
    settings: [
      {
        key: "duplication",
        type: "boolean",
        description: "the duplication check",
        example: "sensors.structure.duplication false",
      },
      {
        key: "huge_function_limit",
        type: "number",
        description: "the huge function limit",
        example: "sensors.structure.huge_function_limit 500",
      },
    ],
  };
}

function schemasWith(entries: typeof OFFICIAL) {
  const registered = registeredPlugins(entries);

  return new KeyOwnersAdapter(
    fakeIo({
      sensorManifests: true,
      ...registered,
      programs: {
        "recognizer-sense-structure": () => ({
          stdout: JSON.stringify(structureManifest()),
        }),
      },
    }).io,
  ).schemas();
}

describe("a registered structure sensor and the published keys", () => {
  it("publishes no keys of its own and names no conflict", () => {
    const without = schemasWith(OFFICIAL);
    const withStructure = schemasWith([
      ...OFFICIAL,
      { kind: "sensor", name: "structure" },
    ]);

    expect(withStructure.notAnswering).toEqual([]);
    expect(
      withStructure.schema.keys.some((entry) =>
        entry.key.startsWith("sensors.structure."),
      ),
    ).toBe(false);
    expect(withStructure.schema.keys).toEqual(without.schema.keys);
    expect(() =>
      publish([CORE_KEYS, withStructure.schema], "config"),
    ).not.toThrow();
    expect(
      withStructure.schema.keys.some(
        (entry) => entry.key === "sensors.structure.huge_function_limit",
      ),
    ).toBe(false);
  });
});
