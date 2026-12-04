import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Config, type ConfigSections, ExpandedConfig } from "@recognizer/core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseConfig } from "../src/config-parse.js";
import { InputError } from "../src/errors.js";
import {
  type ResponsibilityEntry,
  toResponsibility,
  validateResponsibilities,
} from "../src/responsibilities.js";
import { REPO } from "./helpers.js";

const EXAMPLES = join(REPO, "schema/responsibilities-examples");
const CONFIGS = join(REPO, "schema/config-examples");
describe("validateResponsibilities", () => {
  it.each(readdirSync(join(EXAMPLES, "valid")))("accepts %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid", file), "utf8"),
    );

    expect(validateResponsibilities(value)).toEqual(value);
  });

  it.each(readdirSync(join(EXAMPLES, "invalid")))("rejects %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "invalid", file), "utf8"),
    );

    expect(() => validateResponsibilities(value)).toThrow(InputError);
  });
});

describe("toResponsibility agrees with the schema examples", () => {
  function entries(folder: string, file: string): ResponsibilityEntry[] {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, folder, file), "utf8"),
    ) as { modules: Record<string, ResponsibilityEntry> };

    return Object.values(value.modules);
  }

  it("accepts the one entry across the valid examples", () => {
    const all = readdirSync(join(EXAMPLES, "valid")).flatMap((file) =>
      entries("valid", file),
    );

    expect(all).toHaveLength(1);

    for (const entry of all) {
      expect(() => toResponsibility(entry)).not.toThrow();
    }
  });

  it.each(["blank-line.json", "short-hash.json", "two-lines.json"])(
    "rejects the entry in %s",
    (file) => {
      const all = entries("invalid", file);

      expect(all).toHaveLength(1);
      expect(() => toResponsibility(all[0] as ResponsibilityEntry)).toThrow();
    },
  );

  it.each(["extra-key.json", "schema-version-2.json"])(
    "accepts the entry in %s, which only the file shape refuses",
    (file) => {
      const value = JSON.parse(
        readFileSync(join(EXAMPLES, "invalid", file), "utf8"),
      );

      expect(() => validateResponsibilities(value)).toThrow(InputError);

      for (const entry of entries("invalid", file)) {
        expect(() => toResponsibility(entry)).not.toThrow();
      }
    },
  );
});

describe("config schema examples", () => {
  const validate = new Ajv2020({ allErrors: true }).compile(
    JSON.parse(readFileSync(join(REPO, "schema/config.schema.json"), "utf8")),
  );

  it.each(readdirSync(join(CONFIGS, "valid")))("accepts %s", (file) => {
    const value = parse(readFileSync(join(CONFIGS, "valid", file), "utf8"));

    expect(validate(value)).toBe(true);
  });

  it.each(readdirSync(join(CONFIGS, "invalid")))("rejects %s", (file) => {
    const text = readFileSync(join(CONFIGS, "invalid", file), "utf8");

    if (file === "bad-yaml.yaml") {
      expect(() => parse(text)).toThrow();
    } else {
      expect(validate(parse(text))).toBe(false);
    }
  });
});

describe("parseConfig", () => {
  it.each(
    readdirSync(join(CONFIGS, "valid")).filter(
      (file) =>
        file !== "sensors-crap-short.yaml" &&
        file !== "sensors-mutation-short.yaml" &&
        file !== "sensors-mutation-carry.yaml" &&
        file !== "sensors-short.yaml",
    ),
  )("parses %s", (file) => {
    const text = readFileSync(join(CONFIGS, "valid", file), "utf8");

    expect(parseConfig(text)).toEqual(
      Config.of(
        new ExpandedConfig(parse(text) ?? {}).value() as ConfigSections,
      ),
    );
  });

  it.each(readdirSync(join(CONFIGS, "invalid")))("rejects %s", (file) => {
    const text = readFileSync(join(CONFIGS, "invalid", file), "utf8");

    expect(() => parseConfig(text)).toThrow(InputError);
  });

  it("refuses the duplication short form and names the structure keys", () => {
    const text = readFileSync(
      join(CONFIGS, "invalid/sensors-duplication-short.yaml"),
      "utf8",
    );

    expect(() => parseConfig(text)).toThrow(
      /config\/sensors\/duplication was removed.*sensors\.structure\.duplication; move its settings there \(threshold, min_lines, pair_min_lines, min_nodes\)/,
    );
  });

  it("expands a short form to its command", () => {
    const text = readFileSync(
      join(CONFIGS, "valid/sensors-crap-short.yaml"),
      "utf8",
    );

    expect(parseConfig(text).sensors()?.crap).toEqual({
      command: [
        "recognizer-sense-crap",
        "run",
        "--repository",
        "{repository}",
        "--commit",
        "{commit}",
        "--output",
        "{output}",
        "--settings",
        '{"threshold":20}',
      ],
    });
  });

  it("rejects a crap threshold of zero", () => {
    const text = readFileSync(
      join(CONFIGS, "invalid/sensors-crap-bad-threshold.yaml"),
      "utf8",
    );

    expect(() => parseConfig(text)).toThrow(/config\/sensors\/crap/);
  });

  it("registers the short form as an ordinary sensor", () => {
    const config = parseConfig("sensors:\n  crap: {}\n");

    expect(config.sensors()).toEqual({
      crap: {
        command: [
          "recognizer-sense-crap",
          "run",
          "--repository",
          "{repository}",
          "--commit",
          "{commit}",
          "--output",
          "{output}",
          "--settings",
          "{}",
        ],
      },
    });
  });
});
