import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Config, type ConfigRead } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  GivenStructureSettings,
  type StructureSettings,
} from "../../sensor-structure/src/domain/measurement/structure/structure-settings.value-object.js";
import { parseConfig } from "../src/config-parse.js";
import { REPO } from "./helpers.js";

const resolveStructureSettings = (config: Config): StructureSettings =>
  new GivenStructureSettings(
    config.sensorSettings("structure", JSON),
  ).resolved();

const RETIRED =
  "sensors:\n  mine:\n    command: [mine]\n    manifest: [mine, manifest]\n";
const BAD_DESCRIBER = "describer:\n  command: []\n";
const RETIRED_SECTION = ["describer"] as unknown as ConfigRead;
const SUITE = readFileSync(
  join(REPO, "schema/config-examples/valid/tests-python-activate.yaml"),
  "utf8",
);

describe("the long-function limit", () => {
  const limit = (text: string) => {
    return resolveStructureSettings(parseConfig(text)).long_function_limit;
  };

  it("is 20 when absent and 30 when set", () => {
    expect(
      limit("sensors:\n  structure:\n    warnings:\n      cycle: true\n"),
    ).toBe(20);
    expect(
      limit(
        "sensors:\n  structure:\n    warnings:\n      long_function:\n        limit: 30\n",
      ),
    ).toBe(30);
  });

  it("keeps the switch off when long_function is false", () => {
    const settings = resolveStructureSettings(
      parseConfig(
        "sensors:\n  structure:\n    warnings:\n      long_function: false\n",
      ),
    );

    expect(settings.warnings.long_function).toBe(false);
  });
});

describe("parseConfig by section", () => {
  it("validates only the sections read", () => {
    expect(parseConfig(RETIRED, RETIRED_SECTION)).toEqual(Config.empty());
    expect(() => parseConfig(RETIRED, ["sensors"])).toThrow(
      "manifest is retired",
    );
    expect(() => parseConfig(RETIRED)).toThrow("manifest is retired");
    expect(parseConfig(BAD_DESCRIBER, ["sensors"])).toEqual(Config.empty());
  });

  it("refuses top-level keys that are no section only when reading all", () => {
    expect(() => parseConfig("overlays: {}\n", ["sensors"])).not.toThrow();
    expect(() => parseConfig("overlays: {}\n", "all")).toThrow("overlays");
    expect(() => parseConfig("bogus: 1\n", ["sensors"])).not.toThrow();
    expect(() => parseConfig("bogus: 1\n")).toThrow();
  });

  it("refuses invalid YAML on a non-empty read and never parses an empty one", () => {
    expect(() => parseConfig("a: [\n", RETIRED_SECTION)).toThrow(
      "not valid YAML",
    );
    expect(parseConfig("a: [\n", [])).toEqual(Config.empty());
  });

  it("reads tests whenever sensors is read", () => {
    const text = `sensors:\n  crap: {}\n${SUITE}`;
    const read = parseConfig(text, ["sensors"]);

    expect(read.sensors()?.crap).toBeDefined();
    expect(read.suites()).toHaveLength(1);
    expect(parseConfig(text, ["tests"]).sensors()).toBeUndefined();
    expect(parseConfig(text, ["tests"]).suites()).toHaveLength(1);
  });

  it("applies the duplicate suite reject only when tests is read", () => {
    const twice = `${SUITE}${SUITE.replace("tests:\n", "")}`;

    expect(() => parseConfig(twice, ["sensors"])).toThrow(
      "the test suite name api is used twice",
    );
    expect(parseConfig(twice, RETIRED_SECTION)).toEqual(Config.empty());
  });
});
