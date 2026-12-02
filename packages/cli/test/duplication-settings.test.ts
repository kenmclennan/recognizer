import { DEFAULT_STRUCTURE_SETTINGS } from "@recognizer/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/cli.js";
import { parseConfig } from "../src/config-parse.js";
import { resolveStructureSettings } from "../src/structure-sensor.js";
import { fakeIo, ROOT } from "./support/scan-fake-io.js";
import {
  structureInstalled,
  structureManifestText,
} from "./support/structure-installed.js";

const CONFIG = `${ROOT}/.recognizer/config.yaml`;
const MESSAGE =
  "config/sensors/duplication was removed: the structure sensor checks duplication, set under sensors.structure.duplication; move its settings there (threshold, min_lines, pair_min_lines, min_nodes), or set sensors.structure.duplication to false to switch it off, and delete the sensors.duplication key";

function resolved(text: string) {
  return resolveStructureSettings(parseConfig(text));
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

  it("switch off with false, and read a legacy structure off as the defaults", () => {
    expect(
      resolved("sensors:\n  structure:\n    duplication: false\n"),
    ).toMatchObject({ duplication: false });

    const off = resolved("sensors:\n  structure: off\n");

    expect(off).not.toBe("off");
    expect(off).toMatchObject({
      long_function_limit: 20,
      complexity_limit: 10,
    });
    expect(off).toEqual(DEFAULT_STRUCTURE_SETTINGS);
  });

  it.each([
    [
      "threshold: 0",
      "config/sensors/structure/duplication/threshold must be > 0",
    ],
    [
      "threshold: 1.5",
      "config/sensors/structure/duplication/threshold must be <= 1",
    ],
    [
      "threshold: true",
      "config/sensors/structure/duplication/threshold must be number",
    ],
    [
      "min_lines: 0",
      "config/sensors/structure/duplication/min_lines must be >= 1",
    ],
    [
      "min_lines: 1.5",
      "config/sensors/structure/duplication/min_lines must be integer",
    ],
    [
      "pair_min_lines: 0",
      "config/sensors/structure/duplication/pair_min_lines must be >= 1",
    ],
    [
      "min_nodes: 0",
      "config/sensors/structure/duplication/min_nodes must be >= 1",
    ],
    [
      "nonesuch: 1",
      "config/sensors/structure/duplication must NOT have additional properties (nonesuch)",
    ],
  ])("refuse %s with the config schema's message", (line, message) => {
    expect(
      refusal(`sensors:\n  structure:\n    duplication:\n      ${line}\n`),
    ).toBe(message);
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

  it("refuse the retired sensor in every form, before any schema message", () => {
    expect(refusal("sensors:\n  duplication: {}\n")).toBe(MESSAGE);
    expect(refusal("sensors:\n  duplication:\n    threshold: 0.9\n")).toBe(
      MESSAGE,
    );
    expect(refusal("sensors:\n  duplication:\n    command: [mine]\n")).toBe(
      MESSAGE,
    );
    expect(refusal("sensors:\n  duplication:\n    threshold: 7\n")).toBe(
      MESSAGE,
    );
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

  it("the doctor reports the same sentence parseConfig refuses with", () => {
    const texts = [
      "sensors:\n  duplication:\n    threshold: 0.9\n",
      "sensors:\n  unused-exports: {}\n",
      "sensors:\n  structure:\n    duplication:\n      threshold: 1.5\n",
    ];

    vi.spyOn(process, "cwd").mockReturnValue(ROOT);

    for (const text of texts) {
      const fake = fakeIo({ commit: "abc123", files: { [CONFIG]: text } });

      run(["doctor", "--json"], fake.io);

      const problems = JSON.parse(fake.out()).areas[0].problems;

      expect(problems.map((one: { line: string }) => one.line)).toEqual(
        refusal(text).split("\n"),
      );
    }
  });

  it("the doctor reports one config-invalid line for a bad duplication value", () => {
    vi.spyOn(process, "cwd").mockReturnValue(ROOT);

    const fake = fakeIo({
      commit: "abc123",
      files: {
        [CONFIG]:
          "sensors:\n  structure:\n    duplication:\n      threshold: 1.5\n",
      },
    });

    run(["doctor", "--json"], fake.io);

    const problems = JSON.parse(fake.out()).areas[0].problems;

    expect(
      problems.map((one: { code: string; line: string }) => [
        one.code,
        one.line,
      ]),
    ).toEqual([
      [
        "config-invalid",
        "config/sensors/structure/duplication/threshold must be <= 1",
      ],
    ]);
  });
});
