import { describe, expect, it } from "vitest";
import { PluginProgram } from "../../src/domain/plugins/plugin-program.value-object.js";
import {
  AcceptConfigUseCase,
  Config,
  ConfigInspection,
  type ConfigOptions,
  type ConfigRead,
  type ConfigSections,
  SensorShortForms,
  SensorsSection,
} from "../../src/index.js";
import { FakeConfigSchema } from "../fakes/fake-config-schema.js";

function accept(
  document: unknown,
  read: ConfigRead = "all",
  options: ConfigOptions = {},
  configSchema = new FakeConfigSchema(),
) {
  return new AcceptConfigUseCase({ configSchema, json: JSON }).execute(
    document,
    read,
    options,
  );
}

function refusalOf(document: unknown, options: ConfigOptions = {}) {
  const outcome = accept(document, "all", options);

  return outcome.status === "refused" ? outcome.messages : outcome;
}

function seenBySchema(
  document: unknown,
  read: ConfigRead = "all",
  options: ConfigOptions = {},
) {
  const configSchema = new FakeConfigSchema();

  accept(document, read, options, configSchema);

  expect(configSchema.checked).toHaveLength(1);

  return configSchema.checked[0] as Record<string, unknown>;
}

const SPREAD = {
  scanners: { csharp: "csharp-alt" },
  sensors: { crap: { coverage_limit: 0.7 } },
  tests: [{ name: "unit", command: ["npm", "test"] }],
  describer: { command: ["describe"] },
};

describe("acceptConfig", () => {
  it("accepts a read of nothing as an empty config", () => {
    const configSchema = new FakeConfigSchema();

    expect(accept({ overlays: 1, bogus: 2 }, [], {}, configSchema)).toEqual({
      status: "accepted",
      config: Config.empty(),
    });
    expect(configSchema.checked).toEqual([]);
  });

  it("a sensors read keeps tests and drops other sections", () => {
    expect(Object.keys(seenBySchema(SPREAD, ["sensors"])).sort()).toEqual([
      "sensors",
      "tests",
    ]);
  });

  it("a tests read drops sensors", () => {
    expect(Object.keys(seenBySchema(SPREAD, ["tests"]))).toEqual(["tests"]);
  });

  it("skip-retired drops retired keys and the sections they empty", () => {
    const seen = seenBySchema(
      {
        overlays: { crap: ["x"] },
        sensors: {
          structure: { warnings: { hub: true } },
          crap: { coverage_limit: 0.7 },
        },
      },
      "all",
      { skipRetired: true },
    );

    expect(seen).toEqual({ sensors: { crap: { coverage_limit: 0.7 } } });
  });

  it("skip-retired moves sensors.duplication under structure", () => {
    const seen = seenBySchema(
      { sensors: { duplication: { threshold: 0.5 } } },
      "all",
      { skipRetired: true },
    );

    expect(seen).toEqual({
      sensors: { structure: { duplication: { threshold: 0.5 } } },
    });
  });

  it("skip-retired refuses an unknown duplication setting", () => {
    expect(
      refusalOf(
        { sensors: { duplication: { bogus: 1, other: 2 } } },
        { skipRetired: true },
      ),
    ).toEqual(["config/sensors/duplication unknown setting: bogus, other"]);
  });

  it("drops tolerated keys without skip-retired", () => {
    const seen = seenBySchema({
      sensors: { thresholds: { coverage: 0.5 }, crap: { coverage_limit: 1 } },
    });

    expect(seen).toEqual({ sensors: { crap: { coverage_limit: 1 } } });
  });

  it("refuses in order: retired overlays, retired sensors, empty sections, other retired keys", () => {
    const overlays = { overlays: { crap: ["x"] }, sensors: { crap: null } };
    const sensor = {
      sensors: {
        duplication: { threshold: 0.5 },
        structure: { duplication: { bogus: 1 } },
      },
    };
    const empty = {
      sensors: { crap: null, structure: { warnings: { hub: true } } },
    };

    expect(ConfigInspection.of(overlays).emptySections()).toHaveLength(1);
    expect(refusalOf(overlays)).toEqual([
      ConfigInspection.of(overlays).retiredKeys()[0]?.message,
    ]);

    expect(ConfigInspection.of(sensor).emptySections()).toHaveLength(0);
    expect(refusalOf(sensor)).toEqual([
      SensorsSection.of(sensor).retiredSensors()[0]?.message,
    ]);

    expect(ConfigInspection.of(empty).retiredKeys()).toHaveLength(1);
    expect(refusalOf(empty)).toEqual([
      ConfigInspection.of(empty).emptySections()[0]?.message,
    ]);

    const retired = { sensors: { structure: { warnings: { hub: true } } } };

    expect(refusalOf(retired)).toEqual([
      ConfigInspection.of(retired).retiredKeys()[0]?.message,
    ]);
  });

  it("accepts a legacy structure off", () => {
    expect(accept({ sensors: { structure: "off" } })).toEqual({
      status: "accepted",
      config: Config.of({ sensors: { structure: "off" } }),
    });
  });

  it("accepts huge_function_limit under the structure section", () => {
    const outcome = accept({
      sensors: { structure: { huge_function_limit: 60 } },
    });

    expect(outcome.status).toBe("accepted");
    expect(
      outcome.status === "accepted"
        ? outcome.config.sensorSettings("structure", JSON)
        : outcome,
    ).toEqual({ huge_function_limit: 60 });
  });

  it("refuses each early fault with its first message only", () => {
    const twoEmpty = { sensors: { crap: null, mutation: null } };

    expect(ConfigInspection.of(twoEmpty).emptySections()).toHaveLength(2);
    expect(refusalOf(twoEmpty)).toEqual([
      ConfigInspection.of(twoEmpty).emptySections()[0]?.message,
    ]);
  });

  it("expands short forms only for sensors the schema does not name", () => {
    const seen = seenBySchema({
      sensors: { crap: { coverage_limit: 0.7 }, other: { threshold: 3 } },
    });

    expect(seen.sensors).toEqual({
      crap: { coverage_limit: 0.7 },
      other: new SensorShortForms({ other: { threshold: 3 } }).expanded()
        ?.other,
    });
    expect(seen.sensors).toHaveProperty("other.command");
  });

  it("refuses with the schema's messages", () => {
    const configSchema = new FakeConfigSchema();

    configSchema.refusal = ["config/sensors/crap must be number"];

    expect(accept({ sensors: {} }, "all", {}, configSchema)).toEqual({
      status: "refused",
      messages: ["config/sensors/crap must be number"],
    });
  });

  it("refuses an invalid config with no schema message as config is invalid", () => {
    const configSchema = new FakeConfigSchema();

    configSchema.refusal = [];

    expect(accept({ sensors: {} }, "all", {}, configSchema)).toEqual({
      status: "refused",
      messages: ["config is invalid"],
    });
  });

  it("refuses duplicate suites only after the schema check passes", () => {
    const twice = {
      tests: [
        { name: "unit", command: ["a"] },
        { name: "unit", command: ["b"] },
      ],
    };
    const configSchema = new FakeConfigSchema();

    configSchema.refusal = ["config/tests/0 must have required property"];

    expect(accept(twice, "all", {}, configSchema)).toEqual({
      status: "refused",
      messages: ["config/tests/0 must have required property"],
    });
    expect(accept(twice)).toEqual({
      status: "refused",
      messages: [ConfigInspection.of(twice).duplicateSuites()[0]?.message],
    });
  });

  it("accepts a valid config as its expanded form", () => {
    expect(
      accept({
        scanners: { csharp: "csharp-alt" },
        sensors: { crap: { coverage_limit: 0.7 } },
      }),
    ).toEqual({
      status: "accepted",
      config: Config.of({
        scanners: { csharp: "csharp-alt" },
        sensors: new SensorShortForms({
          crap: { coverage_limit: 0.7 },
        }).expanded() as ConfigSections["sensors"],
      }),
    });
  });
});

describe("acceptConfig over a sensor command's settings", () => {
  it("refuses a --settings value that is not JSON, naming the command", () => {
    const program = new PluginProgram("sensor", "crap").text();

    expect(
      refusalOf({
        sensors: { crap: { command: [program, "--settings", "{nope"] } },
      }),
    ).toEqual([
      `sensor settings: the --settings value in the ${program} command is not JSON: "{nope"`,
    ]);
  });

  it("accepts a --settings value that is a JSON object", () => {
    const program = new PluginProgram("sensor", "crap").text();

    expect(
      accept({
        sensors: { crap: { command: [program, "--settings", '{"a":1}'] } },
      }).status,
    ).toBe("accepted");
  });
});
