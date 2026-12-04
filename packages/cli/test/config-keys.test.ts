import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CoreKeys, type KeySchema, KeySchemas } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { parseKeySchema } from "../src/config-keys.js";
import { keysHelp } from "../src/key-command.js";
import { REPO } from "./helpers.js";

const EXAMPLES = join(REPO, "schema/config-keys-examples");
const CONFIG = JSON.parse(
  readFileSync(join(REPO, "schema/config.schema.json"), "utf8"),
);

function examples(kind: string): [string, string][] {
  return readdirSync(join(EXAMPLES, kind)).map((name) => [
    name,
    readFileSync(join(EXAMPLES, kind, name), "utf8"),
  ]);
}

function core(key: string) {
  const found = new CoreKeys().schema().keys.find((entry) => entry.key === key);

  expect(found, key).toBeDefined();

  return found as NonNullable<typeof found>;
}

describe("the key schema examples", () => {
  it("accepts every valid example and refuses every invalid one", () => {
    expect(examples("valid").length).toBeGreaterThan(0);
    expect(examples("invalid").length).toBeGreaterThan(0);

    for (const [name, text] of examples("valid")) {
      expect("schema" in parseKeySchema(text), name).toBe(true);
    }

    for (const [name, text] of examples("invalid")) {
      expect("reason" in parseKeySchema(text), name).toBe(true);
    }
  });

  it("names a keys_version it does not read as the reason", () => {
    const [, text] = examples("invalid").find(([name]) =>
      name.startsWith("other-version"),
    ) as [string, string];

    expect(parseKeySchema(text)).toEqual({
      reason: "its keys_version is 2, not the 1 this recognizer reads",
    });
  });

  it("refuses a document that is not JSON, and one using an undefined placeholder", () => {
    expect(parseKeySchema("nope")).toEqual({
      reason: "it printed invalid JSON",
    });

    const undefinedPlaceholder = JSON.stringify({
      keys_version: 1,
      owner: "x",
      placeholders: {},
      sections: [],
      keys: [
        {
          key: "a.<who>",
          type: "string",
          description: "d",
          example: "a.b c",
        },
      ],
    });
    const parsed = parseKeySchema(undefinedPlaceholder);

    expect("reason" in parsed && parsed.reason).toContain("<who>");
  });
});

describe("the core's own key table", () => {
  it("validates against the key schema", () => {
    expect(
      "schema" in parseKeySchema(JSON.stringify(new CoreKeys().schema())),
    ).toBe(true);
  });

  it("publishes a key for every property the config schema defines for the core's half", () => {
    const sensors = CONFIG.properties.sensors;
    const seen: string[] = [];

    expect(sensors.additionalProperties.properties.command.type).toBe("array");
    expect(core("sensors.<name>.command").multi).toBe(true);
    seen.push("sensors.<name>.command");

    expect(CONFIG.properties.scanners.type).toBe("object");
    expect(core("scanners.<language>").type).toBe("string");
    seen.push("scanners.<language>");

    expect(
      new CoreKeys().schema().keys.filter((entry) => {
        const [first, second] = entry.key.split(".");

        return (
          first === "sensors" && second !== undefined && !second.startsWith("<")
        );
      }),
    ).toEqual([]);
    expect(new CoreKeys().schema().placeholders.warning).toBeUndefined();
    expect(
      new CoreKeys()
        .schema()
        .keys.map((entry) => entry.key)
        .sort(),
    ).toEqual([...seen].sort());
  });

  it("does not publish the retired keys", () => {
    const keys = new CoreKeys().schema().keys.map((entry) => entry.key);

    expect(keys.some((key) => key.includes("distance_threshold"))).toBe(false);
    expect(keys.some((key) => key.includes("stable_abstractions"))).toBe(false);
    expect(keys.some((key) => key.includes("instability_gap"))).toBe(false);
    expect(keys.some((key) => key.includes("composition_roots"))).toBe(false);
  });
});

describe("key defaults", () => {
  const base = (extra: Record<string, unknown>) =>
    JSON.stringify({
      keys_version: 1,
      owner: "x",
      placeholders: {},
      sections: [],
      keys: [
        {
          key: "a.b",
          type: "integer",
          description: "d",
          example: "e",
          ...extra,
        },
      ],
    });

  it("refuses a key that carries more than one of default, defaults and default_text", () => {
    expect(
      "reason" in parseKeySchema(base({ default: 1, defaults: { a: 1 } })),
    ).toBe(true);
    expect(
      "reason" in parseKeySchema(base({ default: 1, default_text: "t" })),
    ).toBe(true);
    expect(
      "reason" in
        parseKeySchema(base({ defaults: { a: 1 }, default_text: "t" })),
    ).toBe(true);
    expect("schema" in parseKeySchema(base({ default: 1 }))).toBe(true);
  });

  it("publishes the defaults of the core table", () => {
    const defaulted = new CoreKeys()
      .schema()
      .keys.filter(
        (entry) => entry.default !== undefined || entry.defaults !== undefined,
      )
      .map((entry) => entry.key);

    expect(defaulted).toEqual([]);
  });

  it("lists the default in the help line of each key form", () => {
    const schema = JSON.parse(base({ default: 30 })) as KeySchema;
    const withDefaults = {
      ...schema,
      keys: [
        {
          ...(schema.keys[0] as object),
          default: undefined,
          defaults: { x: 1, y: 2 },
        },
      ],
    } as unknown as KeySchema;
    const withText = {
      ...schema,
      keys: [
        {
          ...(schema.keys[0] as object),
          default: undefined,
          default_text: "sized from the cores",
        },
      ],
    } as unknown as KeySchema;

    const help = (given: KeySchema) =>
      keysHelp(
        { noun: "config" } as never,
        KeySchemas.of([given]).publish("config"),
      );

    expect(help(schema)).toContain("integer, default 30: d");
    expect(help(withDefaults)).toContain("default x 1, y 2: d");
    expect(help(withText)).toContain("default: sized from the cores: d");
  });
});

describe("merging key schemas", () => {
  const other = (key: string, owner: string): KeySchema => ({
    keys_version: 1,
    owner,
    placeholders: { name: "^.+$" },
    sections: [],
    keys: [{ key, type: "string", description: "d", example: "e" }],
  });

  it("fails the load when two owners publish keys of equal specificity that match one typed key, naming both", () => {
    const schemas = [
      other("sensors.<name>.command", "first"),
      other("sensors.<name>.command", "second"),
    ];

    expect(() => KeySchemas.of(schemas).publish("config")).toThrow(
      /first.*second/,
    );
  });

  it("lets a literal segment sit beside a placeholder one", () => {
    expect(() =>
      KeySchemas.of([
        new CoreKeys().schema(),
        other("sensors.structure.extra", "third"),
      ]).publish("config"),
    ).not.toThrow();
  });
});
