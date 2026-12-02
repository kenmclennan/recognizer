import { describe, expect, it } from "vitest";
import { SensorsSection } from "../../src/index.js";

const DUPLICATION =
  "config/sensors/duplication was removed: the structure sensor checks duplication, set under sensors.structure.duplication; move its settings there (threshold, min_lines, pair_min_lines, min_nodes), or set sensors.structure.duplication to false to switch it off, and delete the sensors.duplication key";
const UNUSED_EXPORTS =
  "config/sensors/unused-exports was removed: it is now the structure warning unused_exports; add unused_exports: true under sensors.structure.warnings, move any entry_points it listed under warnings.orphan.entry_points, and delete the sensors.unused-exports key";

function duplication(settings: unknown) {
  return { sensors: { structure: { duplication: settings } } };
}

describe("retiredSensorsIn", () => {
  it.each([
    ["an empty entry", {}],
    ["a null entry", null],
    ["a false entry", false],
    ["an entry with a command", { command: ["x"] }],
  ])("faults sensors.duplication given %s", (_name, entry) => {
    expect(
      SensorsSection.of({ sensors: { duplication: entry } }).retiredSensors(),
    ).toEqual([{ path: ["sensors", "duplication"], message: DUPLICATION }]);
  });

  it("faults a command-less unused-exports entry", () => {
    expect(
      SensorsSection.of({
        sensors: { "unused-exports": {} },
      }).retiredSensors(),
    ).toEqual([
      { path: ["sensors", "unused-exports"], message: UNUSED_EXPORTS },
    ]);
  });

  it("accepts an unused-exports entry with a command", () => {
    expect(
      SensorsSection.of({
        sensors: { "unused-exports": { command: ["x"] } },
      }).retiredSensors(),
    ).toEqual([]);
  });

  it("lists duplication before unused-exports", () => {
    expect(
      SensorsSection.of({
        sensors: { "unused-exports": {}, duplication: {} },
      })
        .retiredSensors()
        .map((fault) => fault.message),
    ).toEqual([DUPLICATION, UNUSED_EXPORTS]);
  });

  it.each([
    ["a string", "text"],
    ["null", null],
    ["no sensors", {}],
    ["sensors as a list", { sensors: [] }],
  ])("finds nothing in %s", (_name, document) => {
    expect(SensorsSection.of(document).retiredSensors()).toEqual([]);
  });
});

describe("withMovedDuplicationSensor", () => {
  it("moves the four keys under structure", () => {
    const all = {
      threshold: 0.9,
      min_lines: 5,
      pair_min_lines: 7,
      min_nodes: 9,
    };

    expect(
      SensorsSection.of({
        sensors: { duplication: all },
      }).withMovedDuplication(),
    ).toEqual({ document: duplication(all), messages: [] });
  });

  it("moves beside other structure settings", () => {
    expect(
      SensorsSection.of({
        sensors: {
          duplication: { min_lines: 5 },
          structure: { warnings: { cycle: true } },
        },
      }).withMovedDuplication(),
    ).toEqual({
      document: {
        sensors: {
          structure: {
            warnings: { cycle: true },
            duplication: { min_lines: 5 },
          },
        },
      },
      messages: [],
    });
  });

  it.each([
    ["empty", {}],
    ["null", null],
  ])("turns an %s entry into nothing", (_name, entry) => {
    expect(
      SensorsSection.of({
        sensors: { duplication: entry },
      }).withMovedDuplication(),
    ).toEqual({ document: {}, messages: [] });
  });

  it("lets an existing structure.duplication win", () => {
    expect(
      SensorsSection.of({
        sensors: {
          duplication: { min_lines: 5 },
          structure: { duplication: { min_lines: 8 } },
        },
      }).withMovedDuplication().document,
    ).toEqual(duplication({ min_lines: 8 }));
  });

  it("moves false as false", () => {
    expect(
      SensorsSection.of({
        sensors: { duplication: false },
      }).withMovedDuplication(),
    ).toEqual({ document: duplication(false), messages: [] });
  });

  it("returns the message and the unchanged document for an unknown setting", () => {
    const document = { sensors: { duplication: { zed: 1, alpha: 1 } } };

    expect(SensorsSection.of(document).withMovedDuplication()).toEqual({
      document,
      messages: ["config/sensors/duplication unknown setting: alpha, zed"],
    });
  });

  it("refuses a value that is neither a section nor false", () => {
    expect(
      SensorsSection.of({
        sensors: { duplication: 5 },
      }).withMovedDuplication().messages,
    ).toEqual(["config/sensors/duplication must be a section or false"]);
  });

  it("returns a document without the key untouched", () => {
    const document = { sensors: {} };

    expect(SensorsSection.of(document).withMovedDuplication()).toEqual({
      document,
      messages: [],
    });
  });
});

describe("withoutFaultySensorSettings", () => {
  it("keeps a valid structure.duplication", () => {
    const document = duplication({ threshold: 0.5 });

    expect(SensorsSection.of(document).withoutRetiredSensors()).toEqual(
      document,
    );
  });

  it("does not mutate its argument", () => {
    const document = { sensors: { duplication: {} } };

    SensorsSection.of(document).withoutRetiredSensors();

    expect(document).toEqual({ sensors: { duplication: {} } });
  });
});
