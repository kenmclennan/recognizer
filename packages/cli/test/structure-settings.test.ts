import { Config, type ConfigSections, ExpandedConfig } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  GivenStructureSettings,
  type StructureSettings,
} from "../../sensor-structure/src/domain/measurement/structure/structure-settings.value-object.js";

const resolveStructureSettings = (config: Config): StructureSettings =>
  new GivenStructureSettings(
    config.sensorSettings("structure", JSON),
  ).resolved();

describe("the structure settings", () => {
  it("resolve the complexity switch and limit like long_function", () => {
    const resolve = (text: string) => {
      const config = Config.of({
        sensors: { structure: JSON.parse(text) },
      });

      return resolveStructureSettings(config) as StructureSettings;
    };

    expect(resolve("{}").complexity_limit).toBe(10);
    expect(resolve("{}").warnings.complexity).toBe(true);
    expect(
      resolve('{"warnings":{"complexity":{"limit":15}}}').complexity_limit,
    ).toBe(15);
    expect(
      resolve('{"warnings":{"complexity":false}}').warnings.complexity,
    ).toBe(false);
  });

  it("reads the same settings from a mapping and its expanded command", () => {
    const document = {
      sensors: { structure: { warnings: { complexity: { limit: 15 } } } },
    };
    const expanded = new ExpandedConfig(document).value() as {
      sensors: { structure: { command?: string[] } };
    };
    const fromMapping = resolveStructureSettings(
      Config.of(document),
    ) as StructureSettings;
    const fromCommand = resolveStructureSettings(
      Config.of(expanded as ConfigSections),
    ) as StructureSettings;

    expect(expanded.sensors.structure.command?.[0]).toBe(
      "recognizer-sense-structure",
    );
    expect(fromCommand).toEqual(fromMapping);
    expect(fromCommand.complexity_limit).toBe(15);
  });
});
