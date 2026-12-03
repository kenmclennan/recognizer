import { readFileSync } from "node:fs";
import { join } from "node:path";
import { IgnoreRule, PolicyCheck } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.js";
import { validatedRepository as validateScan } from "../../cli/test/repository-from.js";
import { ModuleMeasures } from "../src/domain/measurement/structure/module-measures.value-object.js";

type Edge = [string, string] | [string, string, string];

function scanOf(
  edges: Edge[],
  modules: Array<string | [string, string]> = [],
  seed = 0,
  sealed: string[] = [],
) {
  const rows = modules.map((entry) => {
    const [id, kind] = typeof entry === "string" ? [entry, "module"] : entry;
    const members = sealed.includes(id)
      ? [
          {
            name: "M",
            exported: true,
            kind: "interface",
            line: 1,
            tags: ["sealed"],
          },
        ]
      : [];

    return { id, language: "python", kind, members };
  });

  const rowEdges = edges.map(([from, to, kind], index) => ({
    from,
    to,
    kind: kind ?? "depends",
    line: index + 1,
    ...(kind && kind !== "depends" ? { member: "M", to_member: "M" } : {}),
  }));

  if (seed) {
    rows.reverse();
    rowEdges.reverse();
  }

  return {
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
    modules: rows,
    edges: rowEdges,
    foreign: [],
  };
}

function analysed(
  edges: Edge[],
  modules: Array<string | [string, string]> = [],
  sealed: string[] = [],
) {
  const repository = validateScan(scanOf(edges, modules, 0, sealed));

  return {
    metrics: new ModuleMeasures(repository).metrics(),
    warnings: new PolicyCheck(repository, []).cycleWarnings(),
  };
}

function row(result: ReturnType<typeof analysed>, id: string) {
  const found = result.metrics.find((metric) => metric.id === id);

  if (!found) {
    throw new Error(`no row for ${id}`);
  }

  return found;
}

describe("metrics", () => {
  it("counts distinct files, not edges", () => {
    const result = analysed([
      ["a", "b", "depends"],
      ["a", "b", "inherits"],
      ["c", "b"],
    ]);

    expect(row(result, "a")).toMatchObject({ fan_in: 0, fan_out: 1 });
    expect(row(result, "b")).toMatchObject({ fan_in: 2, fan_out: 0 });
  });

  it("ignores self-edges", () => {
    const result = analysed([["a", "a"]], ["a"]);

    expect(row(result, "a")).toMatchObject({
      fan_in: 0,
      fan_out: 0,
      instability: null,
    });
  });

  it("a foreign target adds nothing to efferent", () => {
    const result = analysed([
      ["a", "b"],
      ["a", "foreign:x"],
    ]);

    expect(row(result, "a")).toMatchObject({ fan_out: 1, efferent: 1 });
    expect(result.metrics.map((metric) => metric.id)).toEqual(["a", "b"]);
  });

  it("scores foreign-only files null and project importers by project imports", () => {
    const result = analysed([
      ["a", "b"],
      ["a", "foreign:os"],
      ["a", "foreign:re"],
      ["c", "a"],
      ["d", "foreign:os"],
    ]);

    expect(row(result, "a")).toMatchObject({ efferent: 1, instability: 0.5 });
    expect(row(result, "b")).toMatchObject({ efferent: 0, instability: 0 });
    expect(row(result, "c")).toMatchObject({ efferent: 1, instability: 1 });
    expect(row(result, "d")).toMatchObject({ efferent: 0, instability: null });
  });

  it("reports null instability for a file with no edges", () => {
    expect(row(analysed([], ["lonely"]), "lonely").instability).toBeNull();
  });

  it("rounds instability to four decimals", () => {
    const result = analysed([
      ["a", "b"],
      ["b", "c"],
      ["d", "b"],
    ]);

    expect(row(result, "b").instability).toBe(0.3333);
  });

  it("marks an interface file abstract", () => {
    const result = analysed([["a", "i"]], [["i", "interface"], "a"]);

    expect(row(result, "i")).toMatchObject({
      kind: "interface",
      abstractness: 1,
    });
    expect(row(result, "a")).toMatchObject({ kind: "module", abstractness: 0 });
  });

  it("gives an edge endpoint missing from files a file row", () => {
    const result = analysed([["a", "ghost"]], ["a"]);

    expect(row(result, "ghost")).toMatchObject({ kind: "module", fan_in: 1 });
  });

  it("drops ignored files and their edges from rows and warnings", () => {
    const scan = validateScan(
      scanOf(
        [
          ["a", "tests/t"],
          ["tests/t", "a"],
          ["a", "b"],
        ],
        ["a", "b", "tests/t"],
      ),
    );
    const result = {
      metrics: new ModuleMeasures(scan, [
        new IgnoreRule({ glob: "tests/**" }),
      ]).metrics(),
    };

    expect(result.metrics.map((metric) => metric.id)).toEqual(["a", "b"]);
    expect(
      new PolicyCheck(scan, [
        new IgnoreRule({ glob: "tests/**" }),
      ]).cycleWarnings(),
    ).toEqual([]);
  });
});

describe("cycle warning", () => {
  it("reports a two-module cycle once", () => {
    const { warnings } = analysed([
      ["a", "b"],
      ["b", "a"],
    ]);

    expect(warnings).toEqual([
      {
        kind: "cycle",
        id: "cycle:a,b",
        principle: "levelization",
        fixPattern: "break-cycle",
        summary: "cycle of 2 files: a, b",
        files: ["a", "b"],
        dependencies: [
          { from: "a", to: "b" },
          { from: "b", to: "a" },
        ],
      },
    ]);
  });

  it("reports a three-module cycle once", () => {
    const { warnings } = analysed([
      ["a", "b"],
      ["b", "c"],
      ["c", "a"],
    ]);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.files).toEqual(["a", "b", "c"]);
  });

  it("reports two disjoint cycles in order of first file", () => {
    const { warnings } = analysed([
      ["x", "y"],
      ["y", "x"],
      ["a", "b"],
      ["b", "a"],
    ]);

    expect(warnings.map((warning) => warning.summary)).toEqual([
      "cycle of 2 files: a, b",
      "cycle of 2 files: x, y",
    ]);
  });

  it("reports nothing for an acyclic graph", () => {
    expect(
      analysed([
        ["a", "b"],
        ["b", "c"],
        ["a", "c"],
      ]).warnings,
    ).toEqual([]);
  });
});

const hierarchy: Edge[] = [
  ["Created", "Event", "implements"],
  ["Deleted", "Event", "implements"],
  ["Event", "Created"],
  ["Event", "Deleted"],
];

const hierarchyModules = ["Event", "Created", "Deleted", "Audit"];

describe("cycle warning - sealed hierarchies", () => {
  it("cycle warning - a sealed type and its direct subtypes are not a cycle", () => {
    const scan = scanOf(hierarchy, hierarchyModules, 0, ["Event"]);

    expect(scan.edges).toHaveLength(4);
    expect(new PolicyCheck(validateScan(scan), []).cycleWarnings()).toEqual([]);
  });

  it("cycle warning - a real dependency of a subtype is reported alone", () => {
    const { warnings } = analysed(
      [...hierarchy, ["Created", "Audit"], ["Audit", "Created"]],
      hierarchyModules,
      ["Event"],
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.summary).toBe("cycle of 2 files: Audit, Created");
    expect(warnings[0]?.files).toEqual(["Audit", "Created"]);
    expect(warnings[0]?.dependencies).toEqual([
      { from: "Audit", to: "Created" },
      { from: "Created", to: "Audit" },
    ]);
  });

  it("cycle warning - a cycle through the base omits the hierarchy edges", () => {
    const { warnings } = analysed(
      [...hierarchy, ["Created", "Audit"], ["Audit", "Event"]],
      hierarchyModules,
      ["Event"],
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.files).toEqual(["Audit", "Created", "Event"]);
    expect(warnings[0]?.dependencies).toEqual([
      { from: "Audit", to: "Event" },
      { from: "Created", to: "Audit" },
    ]);
  });

  it("cycle warning - a hierarchy with no edge out of it reports nothing", () => {
    const { warnings } = analysed(
      [...hierarchy, ["Audit", "Event"]],
      hierarchyModules,
      ["Event"],
    );

    expect(warnings).toEqual([]);
  });

  it("cycle warning - two hierarchies report only the one with a real cycle", () => {
    const { warnings } = analysed(
      [
        ...hierarchy,
        ["Created", "Audit"],
        ["Audit", "Created"],
        ["Left", "Base", "implements"],
        ["Base", "Left"],
      ],
      [...hierarchyModules, "Base", "Left"],
      ["Event", "Base"],
    );

    expect(warnings.map((warning) => warning.summary)).toEqual([
      "cycle of 2 files: Audit, Created",
    ]);
  });

  it("cycle warning - a sealed subinterface joins all three levels", () => {
    const { warnings } = analysed(
      [
        ["Mid", "Top", "implements"],
        ["Leaf", "Mid", "implements"],
        ["Top", "Mid"],
        ["Mid", "Leaf"],
        ["Leaf", "Top"],
      ],
      ["Top", "Mid", "Leaf"],
      ["Top", "Mid"],
    );

    expect(warnings).toEqual([]);
  });

  it("cycle warning - metrics ignore the sealed grouping", () => {
    const plain = analysed(hierarchy, hierarchyModules);
    const sealed = analysed(hierarchy, hierarchyModules, ["Event"]);

    expect(sealed.metrics).toEqual(plain.metrics);
    expect(row(sealed, "Event")).toMatchObject({ fan_in: 2, fan_out: 2 });
  });
});

describe("determinism", () => {
  it("is byte-identical when the scan is shuffled", () => {
    const edges: Edge[] = [
      ["a", "b"],
      ["b", "a"],
      ["c", "a"],
      ["a", "c"],
      ["d", "foreign:z"],
    ];
    const modules = ["a", "b", "c", "d"];
    const forward = validateScan(scanOf(edges, modules));
    const reversed = validateScan(scanOf(edges, modules, 1));
    const both = (repository: typeof forward) =>
      JSON.stringify([
        { metrics: new ModuleMeasures(repository).metrics() },
        new PolicyCheck(repository, []).cycleWarnings(),
      ]);

    expect(both(reversed)).toBe(both(forward));
  });
});

const INFERRED = {
  parameter: "store",
  methods: ["save"],
  class: "Store",
  implementations: [],
};

function inferredScanOf(edges: object[]) {
  return {
    ...scanOf([], ["i/a.py", "o/b.py"]),
    edges,
  };
}

const inferredEdge = (from: string, to: string) => ({
  from,
  to,
  kind: "depends",
  line: 2,
  names: ["save"],
  inferred: INFERRED,
});

const plainEdge = (from: string, to: string) => ({
  from,
  to,
  kind: "depends",
  line: 2,
});

describe("inferred edges", () => {
  it("add no fan-out and no cycle", () => {
    const inferred = validateScan(
      inferredScanOf([
        inferredEdge("i/a.py", "o/b.py"),
        inferredEdge("o/b.py", "i/a.py"),
      ]),
    );
    const withInferred = { metrics: new ModuleMeasures(inferred).metrics() };
    const without = {
      metrics: new ModuleMeasures(validateScan(inferredScanOf([]))).metrics(),
    };

    expect(withInferred).toEqual(without);
    expect(new PolicyCheck(inferred, []).cycleWarnings()).toEqual([]);
  });

  it("do not add a module to the node set", () => {
    const scan = inferredScanOf([inferredEdge("i/a.py", "o/elsewhere.py")]);
    const ids = new ModuleMeasures(validateScan(scan))
      .metrics()
      .map((metric) => metric.id);

    expect(ids).not.toContain("o/elsewhere.py");
  });

  it("count as edges when the same scan has them non-inferred", () => {
    const repository = validateScan(
      inferredScanOf([
        plainEdge("i/a.py", "o/b.py"),
        plainEdge("o/b.py", "i/a.py"),
      ]),
    );

    expect(
      new PolicyCheck(repository, [])
        .cycleWarnings()
        .map((warning) => warning.kind),
    ).toContain("cycle");
  });
});

function expectedScan(): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(REPO, "fixtures/python/expected-scan.json"), "utf8"),
  );
}

function stripped(): Record<string, unknown> {
  const scan = expectedScan() as {
    modules: { members: Record<string, unknown>[] }[];
    calls?: unknown;
  };

  delete scan.calls;

  for (const module of scan.modules) {
    module.members = module.members.map((member) => ({
      name: member.name,
      kind: member.kind,
      line: member.line,
      exported: member.exported,
    }));
  }

  return scan;
}

describe("outlines and calls", () => {
  it("measures identically with and without them", () => {
    expect({
      metrics: new ModuleMeasures(validateScan(expectedScan())).metrics(),
    }).toEqual({
      metrics: new ModuleMeasures(validateScan(stripped())).metrics(),
    });
  });
});
