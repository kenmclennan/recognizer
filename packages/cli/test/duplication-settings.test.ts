import { afterEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  GivenStructureSettings,
} from "../../sensor-structure/src/domain/measurement/structure/structure-settings.value-object.js";
import { parseSettings } from "../../sensor-structure/src/settings.js";
import { run } from "../src/cli.js";
import { parseConfig } from "../src/config-parse.js";
import { fakeIo, ROOT } from "./support/scan-fake-io.js";
import {
  structureInstalled,
  structureManifestText,
} from "./support/structure-installed.js";

const CONFIG = `${ROOT}/.recognizer/config.yaml`;

function resolved(text: string) {
  return new GivenStructureSettings(
    parseConfig(text).sensorSettings("structure", JSON),
  ).resolved();
}

function refusal(text: string): string {
  try {
    parseConfig(text);
  } catch (error) {
    return (error as Error).message;
  }

  return "";
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the structure duplication settings", () => {
  it("default to the sensor's own defaults", () => {
    expect(resolved("")).toEqual(DEFAULT_STRUCTURE_SETTINGS);
    expect((resolved("") as { duplication: unknown }).duplication).toEqual({
      threshold: 0.82,
      min_lines: 4,
      pair_min_lines: 6,
      min_nodes: 20,
    });
  });

  it("take each key's override and keep the other defaults", () => {
    const text = (key: string, value: string) =>
      `sensors:\n  structure:\n    duplication:\n      ${key}: ${value}\n`;

    expect(resolved(text("threshold", "0.9"))).toMatchObject({
      duplication: {
        threshold: 0.9,
        min_lines: 4,
        pair_min_lines: 6,
        min_nodes: 20,
      },
    });
    expect(resolved(text("min_lines", "6"))).toMatchObject({
      duplication: { threshold: 0.82, min_lines: 6 },
    });
    expect(resolved(text("pair_min_lines", "8"))).toMatchObject({
      duplication: { pair_min_lines: 8 },
    });
    expect(resolved(text("min_nodes", "30"))).toMatchObject({
      duplication: { min_nodes: 30 },
    });
  });

  it("switch off with false, and refuse a legacy structure off", () => {
    expect(
      resolved("sensors:\n  structure:\n    duplication: false\n"),
    ).toMatchObject({ duplication: false });
    expect(refusal("sensors:\n  structure: off\n")).toContain(
      "config/sensors/structure must be object",
    );
  });

  it.each([
    ["threshold: 0", "duplication.threshold must be above 0 and at most 1"],
    ["threshold: 1.5", "duplication.threshold must be above 0 and at most 1"],
    ["threshold: true", "duplication.threshold must be above 0 and at most 1"],
    ["min_lines: 0", "duplication.min_lines must be an integer of at least 1"],
    [
      "min_lines: 1.5",
      "duplication.min_lines must be an integer of at least 1",
    ],
    [
      "pair_min_lines: 0",
      "duplication.pair_min_lines must be an integer of at least 1",
    ],
    ["min_nodes: 0", "duplication.min_nodes must be an integer of at least 1"],
    ["nonesuch: 1", "unknown setting duplication.nonesuch"],
  ])("refuse %s with the sensor's own message", (line, message) => {
    const text = `sensors:\n  structure:\n    duplication:\n      ${line}\n`;
    const settings = parseConfig(text);

    expect(parse(text).sensors.structure.duplication).toBeDefined();
    expect(() =>
      parseSettings(JSON.stringify(settings.sensorSettings("structure", JSON))),
    ).toThrow(message);
  });

  it("refuse writing sensors.structure off", () => {
    const fake = fakeIo(structureInstalled());

    expect(
      run(
        ["config", "--repository", ROOT, "sensors.structure", "off"],
        fake.io,
      ),
    ).not.toBe(0);
    expect(fake.files.get(CONFIG)).toBeUndefined();
    expect(fake.err()).toContain("sensors.structure");
  });

  it("read sensors.duplication as a sensor section of its own", () => {
    expect(refusal("sensors:\n  duplication: {}\n")).toBe("");
    expect(refusal("sensors:\n  duplication:\n    threshold: 0.9\n")).toBe("");
    expect(refusal("sensors:\n  duplication:\n    command: [mine]\n")).toBe("");
  });

  it("write and unset through recognizer config", () => {
    const fake = fakeIo(structureInstalled());

    expect(
      run(
        [
          "config",
          "--repository",
          ROOT,
          "sensors.structure.duplication.threshold",
          "0.9",
        ],
        fake.io,
      ),
    ).toBe(0);
    expect(fake.files.get(CONFIG)).toBe(
      "sensors:\n  structure:\n    duplication:\n      threshold: 0.9\n",
    );
    expect(
      run(
        [
          "config",
          "--repository",
          ROOT,
          "--unset",
          "sensors.structure.duplication.threshold",
        ],
        fake.io,
      ),
    ).toBe(0);
    expect(fake.files.get(CONFIG) ?? "").not.toContain("threshold");
  });

  it("list the four keys and the switch", () => {
    const names = (
      JSON.parse(structureManifestText()) as { settings: { key: string }[] }
    ).settings.map((entry) => `sensors.structure.${entry.key}`);

    expect(names).toEqual(
      expect.arrayContaining([
        "sensors.structure.duplication",
        "sensors.structure.duplication.threshold",
        "sensors.structure.duplication.min_lines",
        "sensors.structure.duplication.pair_min_lines",
        "sensors.structure.duplication.min_nodes",
      ]),
    );
  });

  it("the doctor reports a sensors section that names no registered sensor", () => {
    vi.spyOn(process, "cwd").mockReturnValue(ROOT);

    for (const name of ["duplication", "unused-exports"]) {
      const fake = fakeIo({
        commit: "abc123",
        files: { [CONFIG]: `sensors:\n  ${name}:\n    threshold: 0.9\n` },
      });

      run(["doctor", "--json"], fake.io);

      const problems = JSON.parse(fake.out()).areas[0].problems;

      expect(problems.map((one: { line: string }) => one.line)).toEqual([
        `config/sensors/${name} names no registered sensor, so its settings are used by nothing`,
      ]);
    }
  });
});
