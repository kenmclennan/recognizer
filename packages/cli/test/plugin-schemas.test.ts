import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import validateCheck from "../src/generated/check-validator.js";
import validateEvent from "../src/generated/events-validator.js";
import validateManifest from "../src/generated/manifest-validator.js";
import { REPO } from "./helpers.js";

const SUITES = [
  {
    name: "manifest",
    folder: "schema/manifest-examples",
    validate: validateManifest,
  },
  { name: "event", folder: "schema/events-examples", validate: validateEvent },
  { name: "check", folder: "schema/check-examples", validate: validateCheck },
];

function files(folder: string, kind: string): string[] {
  return readdirSync(join(REPO, folder, kind)).filter((name) =>
    name.endsWith(".json"),
  );
}

function load(folder: string, kind: string, name: string): unknown {
  return JSON.parse(readFileSync(join(REPO, folder, kind, name), "utf8"));
}

const UNKNOWN_KEY_PLACES = [
  { file: "scanner.json", pointer: "" },
  { file: "sensor-crap.json", pointer: "" },
  { file: "describer.json", pointer: "" },
  { file: "sensor-crap.json", pointer: "/settings/0" },
  { file: "sensor-crap.json", pointer: "/settings/0/limit" },
  { file: "sensor-crap.json", pointer: "/metrics/0" },
  { file: "sensor-crap.json", pointer: "/findings/0" },
  { file: "sensor-crap.json", pointer: "/findings/0/group" },
  { file: "sensor-crap.json", pointer: "/findings/0/sentence" },
  { file: "sensor-crap.json", pointer: "/findings/0/sentence/parts/0/0" },
  { file: "sensor-crap.json", pointer: "/principles/0" },
  { file: "sensor-crap.json", pointer: "/principles/0/citation" },
  { file: "sensor-mutation.json", pointer: "/suite_keys" },
  { file: "sensor-mutation.json", pointer: "/suite_keys/section" },
  { file: "sensor-mutation.json", pointer: "/planned_work" },
  { file: "scanner.json", pointer: "/languages/0" },
  { file: "scanner-setup-survey.json", pointer: "/setup_survey" },
  { file: "scanner-language-rules.json", pointer: "/languages/0/grammars/0" },
  { file: "describer.json", pointer: "/prices/haiku" },
];

function closedPointers(node: unknown, pointer: string): string[] {
  if (node === null || typeof node !== "object") {
    return [];
  }

  const own =
    !Array.isArray(node) &&
    (node as Record<string, unknown>).additionalProperties === false
      ? [pointer]
      : [];

  return [
    ...own,
    ...Object.entries(node).flatMap(([step, child]) =>
      closedPointers(child, `${pointer}/${step}`),
    ),
  ];
}

describe.each(SUITES)("$name schema examples", ({ folder, validate }) => {
  it("has valid and invalid examples to check", () => {
    expect(files(folder, "valid").length).toBeGreaterThan(0);
    expect(files(folder, "invalid").length).toBeGreaterThan(0);
  });

  it.each(files(folder, "valid"))("accepts valid/%s", (name) => {
    expect(validate(load(folder, "valid", name))).toBe(true);
  });

  it.each(files(folder, "invalid"))("rejects invalid/%s", (name) => {
    expect(validate(load(folder, "invalid", name))).toBe(false);
  });
});

describe("the manifest schema", () => {
  it("copies the settings entry shape of config-keys.schema.json", () => {
    const manifest = JSON.parse(
      readFileSync(join(REPO, "schema/manifest.schema.json"), "utf8"),
    );
    const keys = JSON.parse(
      readFileSync(join(REPO, "schema/config-keys.schema.json"), "utf8"),
    );

    const display = [
      "label",
      "labels",
      "unit",
      "units",
      "order",
      "limit",
      "section",
      "scope",
      "switch",
      "choices_by",
    ];
    const {
      properties: { ...shown },
      not: { anyOf: exclusives },
      ...rest
    } = manifest.$defs.setting;

    for (const name of display) {
      delete shown[name];
    }

    const { additionalProperties, ...item } = keys.properties.keys.items;

    expect({
      ...rest,
      properties: shown,
      not: { anyOf: exclusives.slice(0, 3) },
    }).toEqual(item);
    expect(additionalProperties).toBe(false);
    expect(exclusives).toHaveLength(7);
  });

  it("closes only the four finding-condition forms", () => {
    const manifest = JSON.parse(
      readFileSync(join(REPO, "schema/manifest.schema.json"), "utf8"),
    );

    expect(closedPointers(manifest, "#")).toEqual([
      "#/$defs/condition/oneOf/0",
      "#/$defs/condition/oneOf/1",
      "#/$defs/condition/oneOf/2",
      "#/$defs/condition/oneOf/3",
    ]);
  });

  it.each(UNKNOWN_KEY_PLACES)(
    "accepts an unknown key at $file#$pointer",
    ({ file, pointer }) => {
      const manifest = load("schema/manifest-examples", "valid", file);

      expect(validateManifest(manifest)).toBe(true);

      const target = pointer
        .split("/")
        .slice(1)
        .reduce<unknown>(
          (node, step) =>
            node !== null && typeof node === "object"
              ? (node as Record<string, unknown>)[step]
              : undefined,
          manifest,
        );

      expect(target).toBeTypeOf("object");
      expect(Array.isArray(target)).toBe(false);

      (target as Record<string, unknown>).later_key = 1;

      expect(validateManifest(manifest)).toBe(true);
    },
  );

  it("holds the protocol the CLI judges against", () => {
    const protocol = JSON.parse(
      readFileSync(join(REPO, "schema/protocol.json"), "utf8"),
    );

    expect(protocol).toEqual({ protocol: 7 });
  });

  it("accepts a pattern declaration and a values declaration and refuses a declaration with both, with neither, or with an upper-case name", () => {
    const base = JSON.parse(
      readFileSync(
        join(REPO, "schema/manifest-examples/valid/scanner.json"),
        "utf8",
      ),
    ) as Record<string, unknown>;
    const withPlaceholders = (placeholders: unknown) =>
      validateManifest({ ...base, placeholders });

    expect(validateManifest(base)).toBe(true);
    expect(
      withPlaceholders({
        metric: { pattern: "^[a-z]+$", description: "a metric" },
      }),
    ).toBe(true);
    expect(
      withPlaceholders({
        mode: { values: ["fast", "slow"], description: "m" },
      }),
    ).toBe(true);
    expect(
      withPlaceholders({
        mode: { pattern: "^a$", values: ["a"], description: "m" },
      }),
    ).toBe(false);
    expect(withPlaceholders({ mode: { description: "m" } })).toBe(false);
    expect(
      withPlaceholders({ Metric: { pattern: "^a$", description: "m" } }),
    ).toBe(false);
  });
});
