import { describe, expect, it } from "vitest";
import { FIXTURE_LANGUAGES } from "./language-behaviour-fixture.js";
import {
  CHECK_BASELINE,
  checkBaselineText,
  checkScan,
  checkScenario,
  hashedScan,
} from "./support/check-scenario.js";
import { type CliScenario, cliScenario } from "./support/cli-scenario.js";
import { FakeStructureSensor } from "./support/fake-structure-sensor.js";
import { StructureFindingFactory } from "./support/structure-finding-factory.js";
import { StructureMeasureFactory } from "./support/structure-measure-factory.js";
import {
  StructureResultFactory,
  type StructureResultParts,
} from "./support/structure-result-factory.js";

const PARTLY_CHECKED =
  "partly checked: 9 files in python: the installed scanner publishes no supertype rules for them, so their supertype findings are unknown, not clean\n";
const ALL = FIXTURE_LANGUAGES.map((one) => one.name);
const NAMED = "shop/adapters/sql_store.py";
const OTHER = "shop/main.py";

function sensed(parts: StructureResultParts = {}) {
  const measures = new StructureMeasureFactory();

  return new FakeStructureSensor(
    new StructureResultFactory().result({
      metrics: [measures.module({ id: OTHER })],
      ...parts,
    }),
  );
}

function baseline(violations: Record<string, unknown>[]) {
  return `${JSON.stringify({ schema_version: 1, violations }, null, 2)}\n`;
}

function untouched(scenario: Pick<CliScenario, "root" | "repository">) {
  return scenario.root.io.run("git", [
    "-C",
    scenario.repository,
    "status",
    "--porcelain",
  ]).stdout;
}

describe("check in repository mode", () => {
  it("prints the summary and the warnings as text on stdout only", async () => {
    const findings = new StructureFindingFactory();
    const scenario = checkScenario({
      baseline: baseline([
        { from: "src/gone.py", to: "src/other.py", kind: "depends" },
      ]),
      sensor: sensed({
        findings: [
          "shop/domain/order.py",
          "shop/domain/money.py",
          "shop/application/place.py",
          NAMED,
        ].map((file) => findings.violation({ files: [file] })),
        warnings: [findings.warning("orphan", { files: [OTHER] })],
      }),
    });
    const { exit, out, err } = await scenario.check([]);

    expect(exit).toBe(1);
    expect(out).toContain("violations: 4, new: 4, fixed: 1");
    expect(out).toContain("warnings: ");
    expect(err).toBe(PARTLY_CHECKED);
  });

  it("reports metrics and warnings only when there is no policy", async () => {
    const scenario = checkScenario({ policy: false, baseline: false });
    const { exit, out } = await scenario.check(["--json"]);

    expect(exit).toBe(0);
    expect(Object.keys(JSON.parse(out)).sort()).toEqual([
      "folder_metrics",
      "measured",
      "metrics",
      "not_measured",
      "partly_checked",
      "sensors",
      "unmeasured_parts",
      "warnings",
    ]);
  });

  it("refreshes a stale cache first and writes only cache files", async () => {
    const stale = checkScenario({
      sensor: sensed({
        findings: [new StructureFindingFactory().violation({ files: [NAMED] })],
      }),
    });

    await stale.sense();
    stale.cache(
      ".recognizer/cache/scan.python.json",
      JSON.stringify(hashedScan(checkScan, "old")),
    );

    const scanned = stale.scanCalls("python");
    const { exit, out, err } = await stale.run([
      "check",
      "--json",
      "--repository",
      stale.repository,
    ]);

    expect(exit).toBe(1);
    expect(JSON.parse(out).new).toHaveLength(1);
    expect(err).toContain("python:");
    expect(stale.scanCalls("python")).toBeGreaterThan(scanned);
    expect(untouched(stale)).toBe("");
  });

  it("narrows violations, warnings and metrics to the named files", async () => {
    const findings = new StructureFindingFactory();
    const measures = new StructureMeasureFactory();
    const scenario = checkScenario({
      sensor: sensed({
        findings: [
          findings.violation({ files: [NAMED] }),
          findings.violation({ files: [OTHER] }),
        ],
        warnings: [
          findings.warning("orphan", { files: [NAMED] }),
          findings.warning("orphan", { files: [OTHER] }),
        ],
        metrics: [
          measures.module({ id: NAMED }),
          measures.module({ id: OTHER }),
        ],
        folderMetrics: [
          measures.folder({ id: "shop/adapters" }),
          measures.folder({ id: "shop" }),
        ],
      }),
    });
    const report = JSON.parse((await scenario.check([NAMED, "--json"])).out);

    expect(report.violations.map((v: { from: string }) => v.from)).toEqual([
      NAMED,
    ]);
    expect(
      report.warnings.map(
        (w: { evidence: { modules: string[] } }) => w.evidence.modules,
      ),
    ).toEqual([[NAMED]]);
    expect(report.metrics.map((m: { id: string }) => m.id)).toEqual([NAMED]);
    expect(report.folder_metrics.map((m: { id: string }) => m.id)).toEqual([
      "shop/adapters",
    ]);
  });

  it("follows the narrowed set for the exit code", async () => {
    const scenario = checkScenario({
      sensor: sensed({
        findings: [new StructureFindingFactory().violation({ files: [NAMED] })],
      }),
    });

    expect((await scenario.check([OTHER])).exit).toBe(0);
    expect((await scenario.check([NAMED])).exit).toBe(1);
  });

  it("exits 2 for an unknown file", async () => {
    expect((await checkScenario().check(["no/such.py"])).exit).toBe(2);
  });

  it("exits 2 for a baseline flag with a file", async () => {
    const scenario = checkScenario();
    const result = await scenario.check([OTHER, "--update-baseline"]);

    expect(result.exit).toBe(2);
    expect(scenario.read(CHECK_BASELINE)).toBe(checkBaselineText);
    expect(untouched(scenario)).toBe("");
  });

  it("exits 2 for a baseline flag without a policy", async () => {
    const scenario = checkScenario({ policy: false, baseline: false });

    expect((await scenario.check(["--init-baseline"])).exit).toBe(2);
  });
});

describe("check writes the baseline per import", () => {
  const imports = (to: string[], pattern = "a -> b") =>
    to.map((one) => ({
      from: NAMED,
      to: one,
      kind: "depends",
      lines: [1],
      rules: [{ type: "forbid" as const, pattern }],
    }));

  it("init-baseline writes one entry per import and one for an edge under two rules", async () => {
    const findings = new StructureFindingFactory();
    const scenario = checkScenario({
      baseline: false,
      sensor: sensed({
        findings: [
          findings.violation({
            files: [NAMED],
            dependencies: imports(["shop/ports/store.py", "foreign:requests"]),
          }),
          findings.violation({
            files: [NAMED],
            dependencies: imports(["shop/ports/store.py"], "c -> d"),
          }),
        ],
      }),
    });
    const result = await scenario.check(["--init-baseline", "--json"]);
    const written = scenario.readJson<{ violations: { to?: string }[] }>(
      CHECK_BASELINE,
    ).violations;

    expect(result.exit).toBe(0);
    expect(written.map((entry) => entry.to ?? "").sort()).toEqual([
      "foreign:requests",
      "shop/ports/store.py",
    ]);
    expect(JSON.parse(result.out).violations).toHaveLength(2);
  });

  it("update-baseline shrinks by an import of a surviving finding", async () => {
    const requests = { from: NAMED, to: "foreign:requests", kind: "depends" };
    const store = { from: NAMED, to: "shop/ports/store.py", kind: "depends" };
    const kept = [requests, store];
    const stale = {
      from: NAMED,
      to: "shop/application/gone.py",
      kind: "depends",
    };
    const scenario = checkScenario({
      baseline: baseline([requests, stale, store]),
      sensor: sensed({
        findings: [
          new StructureFindingFactory().violation({
            files: [NAMED],
            dependencies: imports(kept.map((one) => one.to)),
          }),
        ],
      }),
    });
    const result = await scenario.check(["--update-baseline"]);
    const written = scenario.readJson<{ violations: unknown[] }>(
      CHECK_BASELINE,
    ).violations;

    expect(result.exit).toBe(0);
    expect(written).toEqual(kept);
  });
});

describe("check with --scan", () => {
  it.each([
    [["--scan", "x.json", "--json"]],
    [["--scan", "x.json", "shop/main.py"]],
    [["--scan", "x.json", "--repository", "/repo"]],
  ])("exits 2 for %j", async (argv) => {
    const scenario = cliScenario({ files: { "x.json": "{}" } });

    expect((await scenario.run(["check", ...argv])).exit).toBe(2);
  });
});

describe("check --scan with files no installed scanner publishes", () => {
  const replay = async (languages?: string[]) => {
    const scenario = checkScenario({
      files: { "x.json": checkScan },
      cache: false,
      ...(languages === undefined ? { languages: ALL } : { languages }),
    });
    const result = await scenario.run([
      "check",
      "--scan",
      `${scenario.repository}/x.json`,
    ]);

    return {
      code: result.exit,
      out: JSON.parse(result.out),
      err: result.err,
    };
  };

  it("prints an unknown line and unknown_files for an unpublished language", async () => {
    const { out, err } = await replay(["typescript"]);
    const pythonFiles = checkScan.modules.filter(
      (one: { language: string }) => one.language === "python",
    );

    expect(pythonFiles.length).toBeGreaterThan(0);
    expect(out.unknown_files.languages).toEqual(["python"]);
    expect(out.unknown_files.files).toHaveLength(pythonFiles.length);
    expect(err).toContain(`unknown: ${pythonFiles.length} files in python:`);
    expect(err).toContain("unknown, not clean");
  });

  it("prints neither for published languages", async () => {
    const { out, err } = await replay();

    expect(out).not.toHaveProperty("unknown_files");
    expect(err).not.toContain("unknown:");
  });

  it("exits the same whether or not the language is published", async () => {
    expect((await replay(["typescript"])).code).toBe((await replay()).code);
  });
});

describe("check --scan with a partly checked language", () => {
  const pythonPaths = () =>
    checkScan.modules
      .filter((one: { language: string }) => one.language === "python")
      .map((one: { id: string }) => one.id)
      .sort();

  const replay = async (
    languages: string[],
    scan: Record<string, unknown> = checkScan,
  ) => {
    const scenario = checkScenario({
      files: { "x.json": scan },
      cache: false,
      languages,
    });
    const result = await scenario.run([
      "check",
      "--scan",
      `${scenario.repository}/x.json`,
    ]);

    return { code: result.exit, out: JSON.parse(result.out), err: result.err };
  };

  it("prints a partly checked line and partly_checked for python", async () => {
    const { out, err } = await replay(ALL);

    expect(pythonPaths().length).toBeGreaterThan(0);
    expect(out.partly_checked).toEqual([
      { language: "python", unchecked: ["supertype"], files: pythonPaths() },
    ]);
    expect(err).toContain(
      `partly checked: ${pythonPaths().length} files in python:`,
    );
    expect(err).toContain("supertype findings are unknown, not clean");
    expect(err).not.toContain("typescript");
  });

  it("exits as it does for the unknown-language run", async () => {
    expect((await replay(ALL)).code).toBe((await replay(["typescript"])).code);
  });

  it("calls an unpublished language unknown, never partly checked", async () => {
    const { out, err } = await replay(["typescript"]);

    expect(out).toHaveProperty("unknown_files");
    expect(out).not.toHaveProperty("partly_checked");
    expect(err).not.toContain("partly checked:");
  });

  it("names both missing kinds for a typescript scan", async () => {
    const typescriptScan = {
      ...checkScan,
      modules: [
        { id: "web/a.ts", language: "typescript", kind: "module", members: [] },
        { id: "web/b.ts", language: "typescript", kind: "module", members: [] },
      ],
      edges: [],
      foreign: [],
    };
    const { err } = await replay(["typescript"], typescriptScan);

    expect(err).toContain(
      "partly checked: 2 files in typescript: the installed scanner publishes no supertype and private-import rules for them, so their supertype and private-import findings are unknown, not clean\n",
    );
  });
});

describe("check in repository mode with a partly checked language", () => {
  it("adds partly_checked to the report", async () => {
    const { out } = await checkScenario().check(["--json"]);
    const report = JSON.parse(out);

    expect(report.partly_checked).toHaveLength(1);
    expect(report.partly_checked[0].language).toBe("python");
    expect(report.partly_checked[0].unchecked).toEqual(["supertype"]);
    expect(report.partly_checked[0].files.length).toBeGreaterThan(0);
  });

  it("prints the line on stderr only", async () => {
    const { out, err } = await checkScenario().check([]);

    expect(err).toContain("partly checked: ");
    expect(out).not.toContain("partly checked:");
  });

  it("narrows files to the named file", async () => {
    const scenario = checkScenario();
    const first = JSON.parse((await scenario.check(["--json"])).out)
      .partly_checked[0].files[0];
    const { out } = await scenario.check(["--json", first]);

    expect(JSON.parse(out).partly_checked).toEqual([
      { language: "python", unchecked: ["supertype"], files: [first] },
    ]);
  });
});

describe("check --scan over committed content with the shipped manifests", () => {
  const replayWith = async (names: string[]) => {
    const scenario = checkScenario({
      files: { "x.json": checkScan },
      cache: false,
      languages: names,
    });
    const result = await scenario.run([
      "check",
      "--scan",
      `${scenario.repository}/x.json`,
    ]);

    return JSON.parse(result.out);
  };

  it("expects no unknown_files with every manifest published", async () => {
    expect(await replayWith(ALL)).not.toHaveProperty("unknown_files");
  });

  it("names the python files when the python entry is removed", async () => {
    const python = checkScan.modules.filter(
      (one: { language: string }) => one.language === "python",
    );
    const report = await replayWith(ALL.filter((name) => name !== "python"));

    expect(python.length).toBeGreaterThan(0);
    expect(report.unknown_files?.languages).toEqual(["python"]);
    expect(report.unknown_files?.files).toHaveLength(python.length);
  });
});

describe("check ranks duplication warnings by lines duplicated", () => {
  const duplicated = (
    findings: StructureFindingFactory,
    name: string,
    sizes: number[],
  ) =>
    findings.warning("duplication", {
      id: `duplication:${name}`,
      summary: `summary duplication:${name}`,
      files: [OTHER],
      members: sizes.map((size, index) => ({
        file: OTHER,
        name: `m${index}`,
        lines: [1, size] as [number, number],
      })),
    });

  const order = [
    "summary duplication:b",
    "summary duplication:d",
    "summary duplication:c",
    "summary duplication:a",
  ];

  it("lists the warning lines largest first, ties by id, in text and in json", async () => {
    const findings = new StructureFindingFactory();
    const scenario = checkScenario({
      sensor: sensed({
        warnings: [
          duplicated(findings, "a", [6, 6]),
          duplicated(findings, "b", [5, 5, 5, 5]),
          duplicated(findings, "c", [7, 7]),
          duplicated(findings, "d", [10, 10]),
        ],
      }),
    });

    const text = (await scenario.check([])).out.split("\n");
    const at = order.map((summary) =>
      text.findIndex((line) => line.includes(summary)),
    );

    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));

    const json = JSON.parse((await scenario.check(["--json"])).out);
    const ids = json.warnings
      .filter((warning: { summary: string }) =>
        warning.summary.startsWith("summary duplication:"),
      )
      .map((warning: { summary: string }) => warning.summary);

    expect(ids).toEqual(order);
  });
});

describe("orphan test importers in the report", () => {
  const LONELY = "shop/legacy/helpers.py";

  function importers(testFiles: number, unknownAt = 12) {
    const found = [];

    for (let at = 1; at <= testFiles; at += 1) {
      found.push({
        file: `tests/t${String(at).padStart(2, "0")}.py`,
        names:
          at === unknownAt
            ? []
            : at === 10 || at === 11
              ? ["Big", "Small"]
              : ["Small"],
      });
    }

    return found;
  }

  async function runOn(
    testImporters: { file: string; names: string[] }[],
    ...flags: string[]
  ) {
    const scenario = checkScenario({
      policy: false,
      baseline: false,
      sensor: sensed({
        warnings: [
          new StructureFindingFactory().warning("orphan", {
            files: [LONELY],
            ...(testImporters.length > 0 ? { testImporters } : {}),
          }),
        ],
      }),
    });

    return (await scenario.check(flags)).out;
  }

  function lonely(out: string) {
    return JSON.parse(out).warnings.find(
      (one: { id: string; evidence: { modules: string[] } }) =>
        one.id === "orphan" && one.evidence.modules[0] === LONELY,
    );
  }

  it("prints at most 10 test files with their names and counts the rest", async () => {
    const lines = (await runOn(importers(12))).split("\n");
    const at = lines.findIndex((line) => line.startsWith(`warning: ${LONELY}`));

    expect(at).toBeGreaterThanOrEqual(0);
    expect(lines[at + 1]).toBe("  tests/t01.py: Small");
    expect(lines[at + 10]).toBe("  tests/t10.py: Big, Small");
    expect(lines[at + 11]).toBe("  and 2 more test files");
  });

  it("prints several names and names unknown", async () => {
    const out = await runOn(importers(2, 2));

    expect(out).toContain("\n  tests/t01.py: Small\n");
    expect(out).toContain("\n  tests/t02.py: (names unknown)\n");
    expect(out).not.toContain("more test files");
    expect(await runOn(importers(10))).toContain("  tests/t10.py: Big, Small");
  });

  it("carries every test importer in --json", async () => {
    const warning = lonely(await runOn(importers(12), "--json"));

    expect(warning.evidence.test_importers).toHaveLength(12);
    expect(warning.evidence.test_importers[10]).toEqual({
      file: "tests/t11.py",
      names: ["Big", "Small"],
    });
    expect(warning.evidence.test_importers[11]).toEqual({
      file: "tests/t12.py",
      names: [],
    });
  });

  it("prints no test file lines for an orphan nothing imports", async () => {
    const out = await runOn([]);

    expect(out).toContain(`warning: ${LONELY}`);
    expect(out).not.toContain("test file");
  });
});
