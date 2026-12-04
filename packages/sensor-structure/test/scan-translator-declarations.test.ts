import { PluginName } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { validatedRepository as validateScan } from "../../cli/test/repository-from.js";
import { OrphanFindings } from "../src/domain/measurement/structure/orphan-findings.value-object.js";
import { StructureSensing } from "../src/domain/measurement/structure/structure-sensing.value-object.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../src/domain/measurement/structure/structure-settings.value-object.js";
import { UnusedExportFindings } from "../src/domain/measurement/structure/unused-export-findings.value-object.js";

type Edge = [string, string, "depends" | "declares"];

function scanOf(
  edges: Edge[],
  modules: string[] = [],
  exported: string[] = [],
) {
  const ids = new Set([
    ...modules,
    ...edges.flatMap(([from, to]) => [from, to]),
  ]);

  return validateScan({
    schema_version: 7,
    scanner: { name: "t", version: "0" },
    commit: null,
    modified: false,
    files: [],
    selection: {
      extensions: [],
      skip_directory_names: [],
      skip_directory_prefixes: [],
      skip_directory_suffixes: [],
      skip_directories_containing: [],
      skip_file_globs: [],
    },
    modules: [...ids].map((id) => ({
      id,
      language: "rust",
      kind: "module",
      members: exported.includes(id)
        ? [{ name: "Thing", kind: "class", line: 1, exported: true }]
        : [],
    })),
    edges: edges.map(([from, to, kind], index) => ({
      from,
      to,
      kind,
      line: index + 1,
    })),
    foreign: [],
  });
}

const SETTINGS = {
  ...DEFAULT_STRUCTURE_SETTINGS,
  warnings: {
    ...DEFAULT_STRUCTURE_SETTINGS.warnings,
    cycle: true,
  },
};

function sensor(scan: ReturnType<typeof scanOf>) {
  return new StructureSensing(scan, null, SETTINGS, BEHAVIOUR).sense({
    sensor: PluginName.of("structure"),
    commit: "c",
    modified: false,
  });
}

describe("declares edges", () => {
  it("add nothing to fan-in, fan-out or instability and make no cycle", () => {
    const scan = scanOf([
      ["src/lib.rs", "src/a.rs", "declares"],
      ["src/lib.rs", "src/b.rs", "declares"],
      ["src/lib.rs", "src/c.rs", "declares"],
    ]);
    const result = sensor(scan);

    for (const metric of result.metrics) {
      expect(metric.fan_in).toBe(0);
      expect(metric.fan_out).toBe(0);
      expect(metric.efferent).toBe(0);
      expect(metric.afferent).toBe(0);
    }

    expect(
      result.document.findings.filter((found) => found.kind === "cycle"),
    ).toEqual([]);
  });

  it("keep a module only they reach from being an orphan", () => {
    const scan = scanOf([["src/lib.rs", "src/child.rs", "declares"]]);

    expect(
      new OrphanFindings(scan, null, BEHAVIOUR)
        .warnings(["src/lib.rs"], [])
        .map((found) => found.id),
    ).toEqual([]);
  });

  it("leave a module with no edge at all an orphan", () => {
    const scan = scanOf([], ["src/stray.rs"]);

    expect(
      new OrphanFindings(scan, null, BEHAVIOUR)
        .warnings([], [])
        .map((found) => found.id),
    ).toEqual(["orphan:src/stray.rs"]);
  });

  it("separate a declared module from an unreached one in the same scan", () => {
    const scan = scanOf(
      [["src/lib.rs", "src/child.rs", "declares"]],
      ["src/stray.rs"],
    );

    expect(
      new OrphanFindings(scan, null, BEHAVIOUR)
        .warnings(["src/lib.rs"], [])
        .map((found) => found.id),
    ).toEqual(["orphan:src/stray.rs"]);
  });

  it("still count as a whole use of the child for unused_exports", () => {
    const scan = scanOf(
      [["src/lib.rs", "src/child.rs", "declares"]],
      [],
      ["src/child.rs"],
    );

    expect(
      new UnusedExportFindings(scan, null, BEHAVIOUR).warnings(["src/lib.rs"]),
    ).toEqual([]);
  });

  it("are removed as edges and nothing else is", () => {
    const scan = scanOf([
      ["a.rs", "b.rs", "declares"],
      ["a.rs", "c.rs", "depends"],
    ]);

    expect(
      scan.dependencies
        .filter((edge) => edge.countsAsEdge)
        .map((edge) => edge.to),
    ).toEqual(["c.rs"]);
  });
});
