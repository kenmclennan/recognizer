import { join } from "node:path";
import {
  documentFreshness,
  measuredFiles,
  moduleStandings,
  Repository,
  type SensorFindings,
  type SensorFindingsHeader,
  selectionStandings,
  splitDocument,
  suiteStandings,
  visibleFindings,
  worstDisc,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { readSensorFindings } from "../src/index.js";
import { readCachedRepository } from "../src/scan-command.js";
import { readPolicy } from "../src/serve/inputs-ops.js";
import { typescriptScenario } from "./support/index.js";
import { realText } from "./support/serve-state-programs.js";

const REPO = join(__dirname, "../../..");
const TESTS = "digest";

function ids(findings: { id: string }[]): string[] {
  return findings.map((finding) => finding.id);
}

function readFindingsText(text: string, name: string): SensorFindings {
  return readSensorFindings(JSON.parse(text), { name }) as SensorFindings;
}

describe("results.read answers each document's freshness and split", () => {
  it("gives stale, shown and hidden that equal the core answers over the same inputs", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    const text = realText(
      join(REPO, "schema", "findings-examples", "valid", "crap.json"),
    );

    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      text,
    );

    const read = (await root.call("results.read", { repository, tests: TESTS }))
      .ok;
    const held = read.plugins.crap;
    const document = readFindingsText(text, "crap");
    const measured = {
      ...(document.inputs === undefined ? {} : { inputs: document.inputs }),
      ...(document.tests === undefined ? {} : { tests: document.tests }),
    };
    const freshness = documentFreshness(Repository.empty, measured, TESTS);
    const split = splitDocument(Repository.empty, document, TESTS);

    expect(document.findings.length).toBeGreaterThan(0);
    expect(held.freshness).toEqual(freshness);
    expect(held.freshness.stale).toBe(
      !freshness.valid || freshness.outOfDate > 0,
    );
    expect(ids(held.shown)).toEqual(ids(split.shown));
    expect(ids(held.hidden)).toEqual(ids(split.hidden));
    expect(held.shown.length + held.hidden.length).toBe(
      document.findings.length,
    );
    await root.close();
  });

  it("answers the findings header without its records, each record once", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });
    const text = realText(
      join(REPO, "schema", "findings-examples", "valid", "crap.json"),
    );
    const stored = readFindingsText(text, "crap");

    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      text,
    );

    const held = (await root.call("results.read", { repository })).ok.plugins
      .crap;

    expect(stored.findings.length).toBeGreaterThan(0);
    expect(Object.hasOwn(held.findings, "findings")).toBe(false);
    expect(held.findings.sensor).toEqual(stored.sensor);
    expect(held.findings.inputs).toEqual(stored.inputs);
    expect(held.findings.commit).toEqual(stored.commit);
    expect(held.shown.length + held.hidden.length).toBe(stored.findings.length);
    await root.close();
  });

  it("gives shown and hidden as null for a plugin with an unreadable findings file", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      "not json",
    );

    const held = (await root.call("results.read", { repository })).ok.plugins
      .crap;

    expect(held.findings).toBeNull();
    expect(held.shown).toBeNull();
    expect(held.hidden).toBeNull();
    expect(held.measured).toBeNull();
    expect(held.sentences).toBeNull();
    await root.close();
  });
});

describe("results.read answers the sentence of each core finding kind", () => {
  const record = (
    id: string,
    kind: string,
    evidence: Record<string, unknown>,
  ) => ({
    id,
    kind,
    severity: "warning",
    principle: "p",
    summary: `summary of ${id}`,
    evidence,
  });

  const CORE = [
    record("v", "rule-violation", {
      modules: ["x/a.py"],
      edges: [{ from: "x/a.py", to: "y/b.py", kind: "depends" }],
    }),
    record("c", "cycle", { modules: ["x/a.py", "x/b.py"] }),
    record("o", "orphan", { modules: ["x/o.py"] }),
    record("u", "unused_exports", {
      modules: ["x/plan.py"],
      members: [{ module: "x/plan.py", name: "a" }],
    }),
    record("p", "private_imports", {
      modules: ["x/p.py"],
      members: [{ module: "y/q.py", name: "n" }],
    }),
    record("l", "long_function", {
      modules: ["x/s.py"],
      members: [{ module: "x/s.py", name: "Store.save" }],
      measures: { lines: 34, limit: 30 },
    }),
    record("x", "complexity", {
      modules: ["x/s.py"],
      members: [{ module: "x/s.py", name: "price" }],
      measures: { complexity: 13, limit: 10 },
    }),
    record("d", "duplication", {
      modules: ["x/a.py", "y/b.py"],
      members: [
        { module: "x/a.py", name: "f", lines: [1, 10] },
        { module: "y/b.py", name: "g", lines: [1, 10] },
      ],
    }),
  ];

  const write = (
    root: ReturnType<typeof typescriptScenario>["root"],
    repository: string,
    findings: unknown[],
  ) => {
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      JSON.stringify({
        findings_version: 1,
        sensor: { name: "crap", version: "1" },
        commit: "c0ffee",
        modified: false,
        settings: {},
        findings,
      }),
    );
  };

  it("gives eight entries for eight kinds, each the sentence the app used to build", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    write(root, repository, CORE);

    const held = (await root.call("results.read", { repository })).ok.plugins
      .crap;

    expect(held.sentences).toEqual({
      v: "a.py imports b.py, which the policy forbids.",
      c: "a.py and b.py import each other.",
      o: "o.py is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
      u: "plan.py exports 1 name no other file imports: a.",
      p: "p.py imports 1 private name from 1 file.",
      l: "Store.save is 34 lines, over the limit of 30.",
      x: "price has complexity 13, over the limit of 10.",
      d: "f in a.py repeats the structure of g in b.py (10 lines).",
    });
    await root.close();
  });

  it("leaves a sensor's own kind out rather than null, among core ones", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    write(root, repository, [
      CORE[1],
      record("k", "crap", {
        modules: ["x/a.py"],
        members: [{ module: "x/a.py", name: "f" }],
        measures: { complexity: 30 },
      }),
    ]);

    const held = (await root.call("results.read", { repository })).ok.plugins
      .crap;

    expect(held.sentences).toEqual({ c: "a.py and b.py import each other." });
    expect(Object.hasOwn(held.sentences, "k")).toBe(false);
    await root.close();
  });
});

describe("results.read answers the files each document measured", () => {
  it("narrows the structure sensor by the repository policy and carries the core answer", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });
    const started = await root.call("scan.start", {
      repository,
      describe: false,
      analysis: false,
      sense: [],
    });

    await root.outcome(started.ok);

    const structure = readCachedRepository(
      root.io,
      repository,
      "typescript",
    ) as Repository;
    const paths = structure.files.map((file) => file.path);
    const ignored = paths[0] as string;

    expect(paths.length).toBeGreaterThan(1);

    const text = JSON.stringify({
      ...JSON.parse(
        realText(
          join(REPO, "schema", "findings-examples", "valid", "crap.json"),
        ),
      ),
      sensor: { name: "structure", version: "1" },
      inputs: Object.fromEntries(structure.scannedHashes()),
    });
    const policyText = `ignore: ["${ignored}"]\n`;
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/structure.json`,
      text,
    );
    root.io.files.writeFile(
      join(repository, ".recognizer", "policy.yaml"),
      policyText,
    );

    const held = (await root.call("results.read", { repository })).ok.plugins
      .structure;
    const expected = measuredFiles(
      structure,
      readPolicy(root.io, repository),
      "structure",
      held.freshness,
    );

    expect(held.measured).toEqual(expected);
    expect(held.measured).not.toContain(ignored);
    expect(held.measured.length).toBeGreaterThan(0);
    await root.close();
  });
});

describe("selectionStandings over the committed structure example", () => {
  it("reads one violation among four records and turns the violating module's folders red", () => {
    const document = readFindingsText(
      realText(
        join(REPO, "schema", "findings-examples", "valid", "structure.json"),
      ),
      "structure",
    );
    const modules = [
      ...new Set(document.findings.flatMap((finding) => finding.files)),
    ];
    const standings = moduleStandings({
      modules,
      documents: [document],
      measured: new Set(),
      published: [],
    });
    const result = selectionStandings({
      modules,
      standings,
      visible: [document.findings],
    });

    expect(result.repository).toEqual({
      count: 4,
      violations: 1,
      level: "violation",
    });
    expect(result.byPath["shop/domain/order.py"]?.level).toBe("violation");
    expect(result.byPath["shop/domain"]?.level).toBe("violation");
    expect(result.byPath.shop?.level).toBe("violation");
  });
});

describe("results.read answers each plugin's suite standings", () => {
  const write = (
    root: ReturnType<typeof typescriptScenario>["root"],
    repository: string,
    name: string,
    text: string,
  ) => {
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/${name}.json`,
      text,
    );
  };

  it("gives suites equal to suiteStandings over the stored document, and null for a document without suites", async () => {
    const { root, repository } = typescriptScenario({
      sensors: ["crap", "mutation"],
    });

    const crapText = realText(
      join(REPO, "schema", "findings-examples", "valid", "suites.json"),
    );

    write(root, repository, "crap", crapText);
    write(
      root,
      repository,
      "mutation",
      realText(
        join(REPO, "schema", "findings-examples", "valid", "mutation.json"),
      ),
    );

    const plugins = (await root.call("results.read", { repository })).ok
      .plugins;
    const header = plugins.crap.findings as SensorFindingsHeader;
    const stored = readFindingsText(crapText, "crap");

    expect(stored.suites?.length).toBeGreaterThan(0);
    expect(plugins.crap.suites).toEqual(suiteStandings(stored.suites));
    expect(Object.hasOwn(header, "suites")).toBe(false);
    expect(header.sensor).toEqual(stored.sensor);
    expect(header.commit).toBe(stored.commit);
    expect(plugins.mutation.findings).not.toBeNull();
    expect(plugins.mutation.suites).toBeNull();
    await root.close();
  });

  it("gives suites as null for a plugin with an unreadable findings file", async () => {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    write(root, repository, "crap", "not json");

    const held = (await root.call("results.read", { repository })).ok.plugins
      .crap;

    expect(held.findings).toBeNull();
    expect(held.suites).toBeNull();
    await root.close();
  });
});

describe("results.read answers the order of the findings documents", () => {
  const findingsAt = (repository: string, name: string) =>
    `${repository}/.recognizer/cache/findings/${name}.json`;

  const sensorText = (name: string) =>
    JSON.stringify({
      ...JSON.parse(
        realText(
          join(REPO, "schema", "findings-examples", "valid", "crap.json"),
        ),
      ),
      sensor: { name, version: "1" },
    });

  function seeded(config?: string) {
    const { root, repository } = typescriptScenario({ sensors: ["crap"] });

    for (const name of ["structure", "crap", "lint"]) {
      root.io.files.writeFile(findingsAt(repository, name), sensorText(name));
    }

    if (config !== undefined) {
      root.io.files.writeFile(`${repository}/.recognizer/config.yaml`, config);
    }

    return { root, repository };
  }

  it("lists structure first and then the sensors in read order", async () => {
    const { root, repository } = seeded();
    const read = (await root.call("results.read", { repository })).ok;
    const names = Object.keys(read.plugins);

    expect(names[0]).not.toBe("structure");
    expect(read.documentOrder[0]).toBe("structure");
    expect(read.documentOrder.slice(1)).toEqual(
      names.filter((name) => name !== "structure"),
    );
    await root.close();
  });

  it("leaves structure out when the sensor is off", async () => {
    const { root, repository } = seeded("sensors:\n  structure: off\n");
    const read = (await root.call("results.read", { repository })).ok;

    expect(read.plugins.structure.findings).not.toBeNull();
    expect(read.documentOrder).not.toContain("structure");
    expect(read.documentOrder).toContain("crap");
    await root.close();
  });

  it("lists the valid file, omits the invalid one and still answers its problem", async () => {
    const { root, repository } = seeded();

    root.io.files.writeFile(findingsAt(repository, "lint"), "not json");

    const read = (await root.call("results.read", { repository })).ok;

    expect(read.documentOrder).toContain("crap");
    expect(read.documentOrder).not.toContain("lint");
    expect(read.plugins.lint.findingsProblem).not.toBeNull();
    await root.close();
  });
});

describe("results.read answers each plugin's visible findings and each module's standing", () => {
  type Scenario = ReturnType<typeof typescriptScenario>;

  const scanned = async (sensors: string[]) => {
    const { root, repository } = typescriptScenario({ sensors });
    const started = await root.call("scan.start", {
      repository,
      describe: false,
      analysis: false,
      sense: [],
    });

    await root.outcome(started.ok);

    const structure = readCachedRepository(
      root.io,
      repository,
      "typescript",
    ) as Repository;
    const paths = structure.files.map((file) => file.path);

    expect(paths.length).toBeGreaterThan(1);

    return { root, repository, structure, paths };
  };

  const base = () =>
    JSON.parse(
      realText(join(REPO, "schema", "findings-examples", "valid", "crap.json")),
    ) as Record<string, unknown> & { sensor: unknown };

  const violationRecord = (from: string, to: string) => ({
    id: `rule-violation:level a -> b:${from}`,
    kind: "rule-violation",
    severity: "violation",
    principle: "dependency-inversion-principle",
    summary: `depends on ${to} at line 1`,
    evidence: {
      modules: [from],
      edges: [
        {
          from,
          to,
          kind: "depends",
          lines: [1],
          rules: [{ type: "level", from_level: "a", to_level: "b" }],
        },
      ],
    },
  });

  const writeDocument = (
    root: Scenario["root"],
    repository: string,
    structure: Repository,
    name: string,
    findings: unknown[],
  ) => {
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/${name}.json`,
      JSON.stringify({
        ...base(),
        sensor: { name, version: "1" },
        inputs: Object.fromEntries(structure.scannedHashes()),
        findings,
      }),
    );
  };

  const writeBaseline = (
    root: Scenario["root"],
    repository: string,
    from: string,
    to: string,
  ) => {
    root.io.files.writeFile(
      `${repository}/.recognizer/baselines/violations.json`,
      JSON.stringify({
        schema_version: 1,
        violations: [{ from, to, kind: "depends" }],
      }),
    );
  };

  it("omits a baselined violation from visible, keeps it in shown, and does not turn the module red", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);

    const before = (await root.call("results.read", { repository })).ok;

    expect(before.plugins.structure.visible.length).toBe(1);
    expect(before.modules[from]?.disc).toBe("red");

    writeBaseline(root, repository, from, to);

    const ok = (await root.call("results.read", { repository })).ok;

    expect(ok.plugins.structure.shown.length).toBe(1);
    expect(ok.plugins.structure.visible).toEqual([]);
    expect(ok.modules[from]?.disc).not.toBe("red");
    await root.close();
  });

  it("answers modules equal to moduleStandings over the same inputs", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);

    const ok = (await root.call("results.read", { repository })).ok;
    const held = ok.plugins.structure;

    expect(Object.keys(ok.modules).length).toBeGreaterThan(0);
    expect(ok.modules).toEqual(
      moduleStandings({
        modules: paths,
        documents: [{ ...held.findings, findings: held.visible }],
        measured: new Set(held.measured),
        published: [],
      }),
    );
    expect(held.visible).toEqual(visibleFindings(held.shown, new Set()));
    await root.close();
  });

  it("results answer publishes a disc per folder", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);

    const ok = (await root.call("results.read", { repository })).ok;
    const folders = Object.entries(ok.folders as Record<string, string>);
    const under = (folder: string) =>
      paths.filter((path) => path.startsWith(`${folder}/`));

    expect(folders.length).toBeGreaterThan(0);

    for (const [folder, disc] of folders) {
      expect(under(folder).length).toBeGreaterThan(0);
      expect(disc).toBe(
        worstDisc(
          under(folder).map((path) => ok.modules[path]?.disc ?? "grey"),
        ),
      );
    }

    const holding = folders.filter(([folder]) => from.startsWith(`${folder}/`));

    expect(holding.length).toBeGreaterThan(0);
    expect(holding.every(([, disc]) => disc === "red")).toBe(true);
    await root.close();
  });

  it("answers each folder's and the repository's standing from the visible records", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);

    const ok = (await root.call("results.read", { repository })).ok;
    const held = ok.plugins.structure;

    expect(Object.keys(ok.selections.byPath).length).toBeGreaterThan(0);
    expect(ok.selections).toEqual(
      selectionStandings({
        modules: paths,
        standings: ok.modules,
        visible: [held.visible],
      }),
    );
    expect(ok.selections.repository).toEqual({
      count: 1,
      violations: 1,
      level: "violation",
    });
    await root.close();
  });

  it("leaves a baselined violation out of the repository standing and every folder above it", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);

    const before = (await root.call("results.read", { repository })).ok;

    expect(before.selections.repository.violations).toBe(1);
    expect(
      Object.values(before.selections.byPath).some(
        (one) => one.level === "violation",
      ),
    ).toBe(true);

    writeBaseline(root, repository, from, to);

    const ok = (await root.call("results.read", { repository })).ok;

    expect(ok.plugins.structure.shown.length).toBe(1);
    expect(ok.selections.repository.violations).toBe(0);
    expect(
      Object.values(ok.selections.byPath).some(
        (one) => one.level === "violation",
      ),
    ).toBe(false);
    await root.close();
  });

  it("counts only the readable plugin's records in the repository standing", async () => {
    const { root, repository, structure, paths } = await scanned([
      "crap",
      "mutation",
    ]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      "not json",
    );

    const ok = (await root.call("results.read", { repository })).ok;

    expect(ok.plugins.crap.visible).toBeNull();
    expect(ok.selections.repository.count).toBe(
      ok.plugins.structure.visible.length,
    );
    await root.close();
  });

  it("answers visible as null beside shown and hidden for an unreadable findings file, and leaves the modules out", async () => {
    const { root, repository, paths } = await scanned(["crap"]);

    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/structure.json`,
      "not json",
    );

    const ok = (await root.call("results.read", { repository })).ok;
    const held = ok.plugins.structure;

    expect(paths.length).toBeGreaterThan(0);
    expect(held.visible).toBeNull();
    expect(held.shown).toBeNull();
    expect(held.hidden).toBeNull();
    expect(ok.modules).toEqual({});
    await root.close();
  });

  it("answers the modules of the readable plugin while naming the unreadable one", async () => {
    const { root, repository, structure, paths } = await scanned([
      "crap",
      "mutation",
    ]);
    const [from, to] = paths as [string, string];

    writeDocument(root, repository, structure, "structure", [
      violationRecord(from, to),
    ]);
    root.io.files.writeFile(
      `${repository}/.recognizer/cache/findings/crap.json`,
      "not json",
    );

    const ok = (await root.call("results.read", { repository })).ok;

    expect(ok.modules[from]?.disc).toBe("red");
    expect(ok.plugins.crap.visible).toBeNull();
    expect(ok.plugins.crap.findingsProblem).not.toBeNull();
    await root.close();
  });

  it("names a warning by the principle a sensor manifest publishes", async () => {
    const { root, repository, structure, paths } = await scanned(["crap"]);
    const file = paths[0] as string;

    writeDocument(root, repository, structure, "crap", [
      {
        id: `crap:${file}::f`,
        kind: "crap",
        severity: "warning",
        principle: "change-risk-anti-patterns",
        summary: "f is risky",
        evidence: { modules: [file] },
      },
    ]);

    const ok = (await root.call("results.read", { repository })).ok;

    expect(ok.modules[file]?.findings[0]?.why).toBe(
      "C.R.A.P. (Change Risk Anti-Patterns)",
    );
    await root.close();
  });
});
