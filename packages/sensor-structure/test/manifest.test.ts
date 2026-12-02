import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { CORE_KEYS, PRINCIPLES as CORE_PRINCIPLES } from "@recognizer/core";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { PROTOCOL } from "../src/manifest.js";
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
];

function pick(entry: Record<string, unknown>) {
  return Object.fromEntries(
    FIELDS.filter((field) => entry[field] !== undefined).map((field) => [
      field,
      entry[field],
    ]),
  );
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

  it("declares every sensors.structure key and huge_function_limit", () => {
    const manifest = printed();

    expect(manifest).toMatchObject({
      kind: "sensor",
      name: "structure",
      check: true,
      long_running: true,
      units: ["modules"],
      runs_tests: false,
      scoped: false,
    });

    const core = CORE_KEYS.keys
      .filter((entry) => entry.key.startsWith("sensors.structure."))
      .map((entry) => ({
        ...entry,
        key: entry.key.slice("sensors.structure.".length),
      }));
    const declared = manifest.settings.filter(
      (entry: { key: string }) => entry.key !== "huge_function_limit",
    );

    expect(declared.map((entry: { key: string }) => entry.key)).toEqual(
      core.map((entry) => entry.key),
    );
    expect(declared.map((entry: { key: string }) => entry.key)).toEqual([
      "duplication",
      "duplication.threshold",
      "duplication.min_lines",
      "duplication.pair_min_lines",
      "duplication.min_nodes",
      "warnings.<warning>",
      "warnings.long_function.limit",
      "warnings.complexity.limit",
      "warnings.orphan.entry_points",
      "warnings.orphan.entry_annotations",
    ]);

    for (const [index, entry] of core.entries()) {
      expect(pick(declared[index])).toEqual(pick(entry));
    }

    expect(manifest.settings).toHaveLength(11);
    expect(manifest.settings.at(-1)).toMatchObject({
      key: "huge_function_limit",
      type: "integer",
      default: 50,
      minimum: 1,
    });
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
