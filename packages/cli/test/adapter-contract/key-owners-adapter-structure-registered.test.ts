import { CoreKeys, KeySchemas } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { KeyOwnersAdapter } from "../../src/adapters/plugins/key-owners-adapter.js";
import { registeredPlugins } from "../registered-plugins.js";
import { fakeIo } from "../scan-helpers.js";
import { structureInstalled } from "../support/structure-installed.js";

const OFFICIAL = [
  { kind: "sensor" as const, name: "crap" },
  { kind: "sensor" as const, name: "mutation" },
];

const STRUCTURE = { kind: "sensor" as const, name: "structure" };

function schemasWith(entries: (typeof OFFICIAL)[number][]) {
  const registered = registeredPlugins(entries);

  return new KeyOwnersAdapter(
    fakeIo({
      sensorManifests: true,
      ...registered,
      programs: structureInstalled().programs,
    }).io,
  ).schemas();
}

function keysOf(schemas: ReturnType<typeof schemasWith>): string[] {
  return schemas.schema.keys.map((entry) => entry.key);
}

describe("a registered structure sensor and the published keys", () => {
  it("publishes its own keys, huge_function_limit among them, and names no conflict", () => {
    const without = schemasWith([]);
    const withStructure = schemasWith([STRUCTURE]);

    expect(
      keysOf(without).some((key) => key.startsWith("sensors.structure.")),
    ).toBe(false);
    expect(withStructure.notAnswering).toEqual([]);
    expect(keysOf(withStructure)).toEqual(
      expect.arrayContaining([
        "sensors.structure.huge_function_limit",
        "sensors.structure.duplication.threshold",
        "sensors.structure.warnings.<warning>",
      ]),
    );
    expect(withStructure.schema.placeholders.warning).toBeDefined();
    expect(() =>
      KeySchemas.of([new CoreKeys().schema(), withStructure.schema]).publish(
        "config",
      ),
    ).not.toThrow();
  });

  it("publishes structure's keys beside crap's", () => {
    const mixed = schemasWith([...OFFICIAL, STRUCTURE]);
    const keys = keysOf(mixed);

    expect(mixed.notAnswering).toEqual([]);
    expect(keys).toEqual(
      expect.arrayContaining([
        "sensors.structure.huge_function_limit",
        "sensors.crap.threshold",
      ]),
    );
    expect(() =>
      KeySchemas.of([new CoreKeys().schema(), mixed.schema]).publish("config"),
    ).not.toThrow();
  });
});
