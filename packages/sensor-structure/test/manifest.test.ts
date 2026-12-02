import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { PRINCIPLES as CORE_PRINCIPLES } from "@recognizer/core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { manifestText, PROTOCOL } from "../src/manifest.js";
import { PRINCIPLES } from "../src/principles.js";
import { findingEntries } from "../src/sentences.js";
import { BIN, CLI, REPO } from "./helpers.js";

const validate = new Ajv2020({ allErrors: true }).compile(
  JSON.parse(readFileSync(join(REPO, "schema/manifest.schema.json"), "utf8")),
);

const FIELDS = [
  "key",
  "type",
  "default",
  "defaults",
  "minimum",
  "exclusiveMinimum",
  "maximum",
  "multi",
  "holds_keys",
];

function pick(entry: Record<string, unknown>) {
  return Object.fromEntries(
    FIELDS.filter((field) => entry[field] !== undefined).map((field) => [
      field,
      entry[field],
    ]),
  );
}

interface SchemaNode {
  type?: string;
  oneOf?: SchemaNode[];
  properties?: Record<string, SchemaNode>;
}

function schemaPaths(node: SchemaNode, prefix: string): string[] {
  const variants = node.oneOf ?? [node];
  const object = variants.find(
    (variant) => variant.type === "object" && variant.properties !== undefined,
  );
  const leaf = variants.some((variant) => variant.type !== "object");
  const own = prefix !== "" && (leaf || object === undefined) ? [prefix] : [];

  return [
    ...own,
    ...Object.entries(object?.properties ?? {}).flatMap(([name, child]) =>
      schemaPaths(child, prefix === "" ? name : `${prefix}.${name}`),
    ),
  ];
}

function printed() {
  const result = spawnSync(process.execPath, [BIN, "manifest"], {
    cwd: makeTempDir("structural-manifest-"),
    encoding: "utf8",
  });

  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");

  return JSON.parse(result.stdout);
}

describe("the manifest verb", () => {
  it("holds the protocol of schema/protocol.json", () => {
    expect(
      JSON.parse(readFileSync(join(REPO, "schema/protocol.json"), "utf8")),
    ).toEqual({ protocol: PROTOCOL });
  });

  it("validates against the manifest schema", () => {
    expect(validate(printed()), JSON.stringify(validate.errors)).toBe(true);
  });

  it("declares its settings with the Settings modal's labels, sections and switches", () => {
    const manifest = printed();

    expect(manifest).toMatchObject({
      kind: "sensor",
      name: "structure",
      display: "Structural",
      settings_title: "Structural analysis",
      check: true,
      long_running: true,
      units: ["modules"],
      runs_tests: false,
      scoped: false,
    });
    expect(manifest.settings).toHaveLength(11);
    expect(
      manifest.settings.map((entry: Record<string, unknown>) => pick(entry)),
    ).toEqual([
      { key: "duplication", type: "boolean" },
      {
        key: "duplication.threshold",
        type: "number",
        default: 0.82,
        exclusiveMinimum: 0,
        maximum: 1,
      },
      { key: "duplication.min_lines", type: "integer", default: 4, minimum: 1 },
      {
        key: "duplication.pair_min_lines",
        type: "integer",
        default: 6,
        minimum: 1,
      },
      {
        key: "duplication.min_nodes",
        type: "integer",
        default: 20,
        minimum: 1,
      },
      {
        key: "warnings.<warning>",
        type: "boolean",
        holds_keys: true,
        defaults: {
          cycle: true,
          orphan: true,
          unused_exports: false,
          private_imports: true,
          long_function: true,
          complexity: true,
        },
      },
      {
        key: "warnings.long_function.limit",
        type: "integer",
        default: 20,
        minimum: 1,
      },
      {
        key: "warnings.complexity.limit",
        type: "integer",
        default: 10,
        minimum: 1,
      },
      { key: "warnings.orphan.entry_points", type: "string", multi: true },
      { key: "warnings.orphan.entry_annotations", type: "string", multi: true },
      { key: "huge_function_limit", type: "integer", default: 50, minimum: 1 },
    ]);
    expect(
      manifest.settings.map((entry: Record<string, unknown>) => [
        entry.key,
        entry.label ?? entry.labels,
        entry.unit,
        entry.section,
        entry.order,
        entry.switch,
      ]),
    ).toEqual([
      ["duplication", undefined, undefined, undefined, undefined, undefined],
      [
        "duplication.threshold",
        "Similarity",
        "0 to 1",
        "Duplication",
        undefined,
        undefined,
      ],
      [
        "duplication.min_lines",
        "Fewest lines compared",
        "lines",
        "Duplication",
        undefined,
        undefined,
      ],
      [
        "duplication.pair_min_lines",
        "Shorter of a pair",
        "lines",
        "Duplication",
        undefined,
        undefined,
      ],
      [
        "duplication.min_nodes",
        "Fewest syntax nodes",
        "nodes",
        "Duplication",
        undefined,
        undefined,
      ],
      [
        "warnings.<warning>",
        {
          cycle: "Import cycles",
          orphan: "Orphan files",
          private_imports: "Private imports",
          unused_exports: "Unused exports",
        },
        undefined,
        "Warnings",
        1,
        undefined,
      ],
      [
        "warnings.long_function.limit",
        "Long function",
        "lines",
        "Limits",
        2,
        { key: "warnings.long_function" },
      ],
      [
        "warnings.complexity.limit",
        "Complexity",
        "paths",
        "Limits",
        3,
        { key: "warnings.complexity" },
      ],
      [
        "warnings.orphan.entry_points",
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ],
      [
        "warnings.orphan.entry_annotations",
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      ],
      ["huge_function_limit", "Huge function", "lines", "Limits", 4, undefined],
    ]);
    expect(manifest.placeholders.warning.values).toEqual([
      "cycle",
      "orphan",
      "unused_exports",
      "private_imports",
      "long_function",
      "complexity",
    ]);
    expect(
      manifest.settings.find(
        (entry: { key: string }) =>
          entry.key === "warnings.long_function.limit",
      ).limit,
    ).toEqual({ metric: "function_length", direction: "above" });
    expect(
      manifest.settings.find(
        (entry: { key: string }) => entry.key === "warnings.complexity.limit",
      ).limit,
    ).toEqual({ metric: "complexity", direction: "above" });
  });

  it("matches the committed manifest fixture apart from its version", () => {
    const { version: _printed, ...printedRest } = JSON.parse(manifestText());
    const { version: _fixture, ...fixtureRest } = JSON.parse(
      readFileSync(join(REPO, "fixtures/structure/manifest.json"), "utf8"),
    );

    expect(fixtureRest).toEqual(printedRest);
  });

  it("matches the config schema's structure section", () => {
    const manifest = printed();
    const declared = (manifest.settings as { key: string }[])
      .flatMap(({ key }) =>
        key.includes("<warning>")
          ? (manifest.placeholders.warning.values as string[]).map((value) =>
              key.replace("<warning>", value),
            )
          : [key],
      )
      .sort();
    const config = JSON.parse(
      readFileSync(join(REPO, "schema/config.schema.json"), "utf8"),
    );

    expect(declared).toEqual(
      schemaPaths(config.properties.sensors.properties.structure, "").sort(),
    );
  });

  it("declares the metrics of the structure overlay", () => {
    const declared = printed().metrics.map(
      (metric: Record<string, unknown>) => ({
        name: metric.name,
        type: metric.type,
        granularity: metric.granularity,
        bad: metric.bad,
      }),
    );

    expect(declared).toEqual(
      JSON.parse(
        readFileSync(
          join(REPO, "fixtures/structure/plugin-parity-expected/metrics.json"),
          "utf8",
        ),
      ),
    );

    const unlisted = printed()
      .metrics.filter((metric: { unlisted?: boolean }) => metric.unlisted)
      .map((metric: { name: string }) => metric.name);

    expect(unlisted).toHaveLength(12);
    expect(unlisted).not.toContain("complexity");
    expect(unlisted).not.toContain("function_length");
    expect(unlisted).not.toContain("duplication");
  });

  it("declares the eight folder metrics at folder granularity", () => {
    const metrics = printed().metrics as {
      name: string;
      granularity: string;
    }[];
    const folders = metrics.filter((metric) => metric.granularity === "folder");

    expect(folders.map((metric) => metric.name)).toEqual([
      "folder_modules",
      "folder_afferent",
      "folder_efferent",
      "folder_instability",
      "folder_exported_members",
      "folder_abstract_members",
      "folder_abstractness",
      "folder_distance",
    ]);
    expect(
      metrics
        .filter((metric) => metric.name.startsWith("folder_"))
        .every((metric) => metric.granularity === "folder"),
    ).toBe(true);
    expect(metrics).toHaveLength(15);
    expect(PROTOCOL).toBe(7);
  });

  it("declares the eight finding kinds", () => {
    const findings = printed().findings;
    const names = [
      ["rule-violation", "Breaks the policy"],
      ["cycle", "Import cycle"],
      ["orphan", "Orphan"],
      ["unused_exports", "Unused exports"],
      ["private_imports", "Private imports"],
      ["long_function", "Long functions"],
      ["complexity", "Complexity"],
      ["duplication", "Duplicated code"],
    ];

    expect(
      findings.map((entry: { kind: string; group: { name: string } }) => [
        entry.kind,
        entry.group.name,
      ]),
    ).toEqual(names);

    for (const entry of findings) {
      expect(entry.help).toBe(entry.group.means);
    }
  });

  it("gives each of the eight finding groups a unique name and plain help sentences", () => {
    const groups = findingEntries().map((entry) => entry.group);

    expect(groups).toHaveLength(8);
    expect(new Set(groups.map((group) => group.name)).size).toBe(8);

    for (const group of groups) {
      expect(group.name).not.toBe("");
      expect(group.means).toMatch(/^[A-Z].*\.$/);
      expect(group.todo).toMatch(/^[A-Z].*\.$/);
      expect(`${group.means}${group.todo}`).not.toMatch(/[<>]/);
    }
  });

  it("names the principle's source once in the long-function, complexity and private-imports help", () => {
    const means = (kind: string) =>
      findingEntries().find((entry) => entry.kind === kind)?.group.means ?? "";
    const count = (text: string, part: string) => text.split(part).length - 1;

    expect(count(means("long_function"), "Clean Code")).toBe(1);
    expect(count(means("complexity"), "McCabe")).toBe(1);
    expect(count(means("private_imports"), "Parnas")).toBe(1);
  });

  it("names no language in any finding group text", () => {
    const language =
      /(?<![\w-])(typescript|kotlin|python|rust|csharp|c#|claude)(?![\w-])/i;
    const groups = findingEntries().map((entry) => entry.group);

    expect(groups).toHaveLength(8);

    for (const group of groups) {
      expect(`${group.name} ${group.means} ${group.todo}`).not.toMatch(
        language,
      );
    }
  });

  it("declares the principles its findings cite", () => {
    const declared = printed().principles;

    expect(declared).toEqual(JSON.parse(JSON.stringify(PRINCIPLES)));
    expect(declared).toHaveLength(8);
  });

  it("holds its principles equal to core's registry while core keeps one", () => {
    expect(PRINCIPLES).toHaveLength(8);
    expect(PRINCIPLES).toEqual(CORE_PRINCIPLES);
  });

  it("declares a principle for every kind the structural findings cite", () => {
    const cited: Record<string, string[]> = {
      "rule-violation": ["dependency-inversion-principle", "repository-policy"],
      cycle: ["levelization"],
      orphan: ["dead-code"],
      unused_exports: ["information-hiding"],
      private_imports: ["information-hiding"],
      long_function: ["small-functions"],
      complexity: ["cyclomatic-complexity-limit"],
      duplication: ["dont-repeat-yourself"],
    };
    const manifest = printed();
    const declared = manifest.principles.map(
      (entry: { id: string }) => entry.id,
    );
    const kinds = manifest.findings.map(
      (entry: { kind: string }) => entry.kind,
    );

    expect(kinds.sort()).toEqual(Object.keys(cited).sort());

    for (const kind of kinds) {
      for (const id of cited[kind]) {
        expect(declared).toContain(id);
      }
    }

    expect([...declared].sort()).toEqual(
      [...new Set(Object.values(cited).flat())].sort(),
    );
  });

  it("exits 2 on a first argument that is not a verb", () => {
    const result = spawnSync(process.execPath, [BIN, "measure"], {
      encoding: "utf8",
    });

    expect(result.status).toBe(2);
  });

  it("passes recognizer plugin check", () => {
    const bin = makeTempDir("structural-bin-");
    const registry = makeTempDir("structural-registry-");
    const settings = makeTempDir("structural-settings-");
    const shim = join(bin, "recognizer-sense-structure");

    writeFileSync(shim, `#!/bin/sh\nexec ${process.execPath} ${BIN} "$@"\n`);
    chmodSync(shim, 0o755);
    writeFileSync(
      join(registry, "sensor-structure.json"),
      `${JSON.stringify({
        registration_version: 1,
        kind: "sensor",
        name: "structure",
        command: [shim],
        manifest: [shim, "manifest"],
        source: "user",
      })}\n`,
    );

    const result = spawnSync(
      process.execPath,
      [CLI, "plugin", "check", "recognizer-sense-structure"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          RECOGNIZER_APP_CONFIG_DIR: settings,
          RECOGNIZER_PLUGIN_DIRS: `:${registry}`,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
        },
      },
    );

    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });
});
