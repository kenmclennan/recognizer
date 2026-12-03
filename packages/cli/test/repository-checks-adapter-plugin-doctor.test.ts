import {
  CachedScans,
  ConfigDiagnosis,
  DeclaredSettings,
  DoctorDiagnosis,
  InstalledPlugin,
  type Manifest,
  type PluginFact,
  type PluginSpec,
  PolicyDiagnosis,
  type PolicyParse,
  type PublishedValues,
  type RegisteredPlugin,
  type RepositoryChecks,
  RepositoryRoot,
  RepositoryTarget,
  ScannerDiagnosis,
  type UnregisteredProgram,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { schemaMessages } from "../src/config-parse.js";
import { reportJson, reportText } from "../src/doctor.js";
import { InputError } from "../src/errors.js";
import { parsePolicy } from "../src/index.js";
import { manifestFor } from "./plugin-path.js";
import { documentValidators } from "./support/document-validators.js";

type DoctorFacts = Context & {
  registered: RegisteredPlugin[];
  unregisteredPrograms: UnregisteredProgram[];
  scanners: InstalledPlugin[];
  plugins(specs: PluginSpec[]): PluginFact[];
};

interface Context {
  repository: string;
  named: boolean;
  configText: string | null;
  policyText: string | null;
  languages: string[];
}

function repositoryChecksOf(
  given: Context,
  keys: PublishedValues,
): RepositoryChecks {
  return {
    configDisplayName: ".recognizer/config.yaml",
    policyDisplayName: ".recognizer/policy.yaml",
    isDirectory: () => true,
    languages: () => given.languages,
    configDocument: () =>
      given.configText === null
        ? { kind: "absent" }
        : { kind: "parsed", document: parse(given.configText) ?? {} },
    configSchemaMessages: (document) => schemaMessages(document),
    publishedKeys: () => keys,
    policyFacts: () => {
      if (given.policyText === null) {
        return { kind: "absent" };
      }

      const text = given.policyText;
      const document: unknown = parse(text);

      return {
        kind: "read",
        keys:
          typeof document === "object" && document !== null
            ? Object.keys(document)
            : [],
        parsed: parsedPolicy(text),
      };
    },
    readCached: () => ({ kind: "absent" }),
    currentHash: () => null,
    commit: () => null,
    dirtyPaths: () => null,
    sensorSettings: () => ({}),
    suites: () => ({ kind: "read", suites: undefined }),
  };
}

function parsedPolicy(text: string): PolicyParse {
  try {
    return { ok: true, rules: parsePolicy(text) };
  } catch (error) {
    return {
      ok: false,
      messages:
        error instanceof InputError
          ? error.messages
          : [(error as Error).message],
    };
  }
}

function buildReport(given: DoctorFacts) {
  const repository = repositoryChecksOf(given, []);
  const root = RepositoryRoot.of(given.repository);
  const target = new RepositoryTarget(given.repository, given.named);
  const diagnosis = new ConfigDiagnosis(
    repository.configDocument(root),
    repository.configDisplayName,
    target,
    {
      plugins: given.registered,
      shadowed: [],
      unreadable: [],
      describer: null,
    },
  );
  const config = diagnosis.parsed()
    ? diagnosis.reading({
        keys: repository.publishedKeys(root),
        schema: repository.configSchemaMessages(diagnosis.cleaned()),
      })
    : diagnosis.reading({ keys: [], schema: [] });
  const policy = new PolicyDiagnosis(
    repository.policyFacts(root),
    repository.policyDisplayName,
    target,
    given.languages,
  );

  return new DoctorDiagnosis({
    repository: given.repository,
    configProblems: config.problems,
    registered: config.registered,
    policyProblems: policy.problems(
      policy.comparesWithScan()
        ? CachedScans.read(root, given.languages, repository).stateAt(
            root,
            repository,
            repository,
          )
        : null,
    ),
    languages: given.languages,
    scanners: given.scanners,
    plugins: given.plugins,
    unregisteredPrograms: given.unregisteredPrograms,
    protocol: documentValidators.facts,
  }).report();
}

const scannerProblems = (
  languages: readonly string[],
  scanners: readonly InstalledPlugin[],
  named: Record<string, string>,
  install: Record<string, string>,
) =>
  new ScannerDiagnosis(
    scanners,
    { named, install },
    documentValidators.facts,
  ).problems(languages);

const MINE: RegisteredPlugin = {
  kind: "sensor",
  name: "mine",
  command: ["recognizer-sense-mine"],
  manifest: ["recognizer-sense-mine", "manifest"],
  source: "user",
};

function facts(overrides: Partial<DoctorFacts> = {}): DoctorFacts {
  return {
    repository: "/repo",
    named: false,
    configText: null,
    policyText: null,
    languages: [],
    registered: [MINE],
    unregisteredPrograms: [],
    scanners: [
      new InstalledPlugin({
        kind: "scanner",
        name: "python",
        command: "/bin/recognizer-scan-python",
        judgement: "current",
        schema: "undeclared",
        manifest: manifestFor("scanner", "python") as unknown as Manifest,
      }),
    ],
    plugins: (specs: PluginSpec[]): PluginFact[] =>
      specs.map((spec) => ({
        ...spec,
        state: {
          status: "read",
          manifest: manifestFor("sensor", "mine", {
            protocol: 1,
          }) as unknown as Manifest,
          judgement: "previous",
          gaps: null,
        },
      })),
    ...overrides,
  };
}

describe("doctor: a plugin on the previous protocol", () => {
  it("is a warning, so the report is ok", () => {
    const report = buildReport(facts());
    const sensors = report.areas.find((one) => one.name === "sensors");

    expect(report.ok).toBe(true);
    expect(report.problems).toBe(0);
    expect(report.warnings).toBe(1);
    expect(sensors?.problems[0]).toMatchObject({
      code: "plugin-protocol",
      severity: "warning",
    });
  });

  it("prints the warning count after the problem count", () => {
    const text = reportText(buildReport(facts()));

    expect(text).toMatch(/warning: .*previous protocol/);
    expect(text.trimEnd().endsWith("No problems\n1 warning")).toBe(true);
  });

  it("carries warnings and each problem's severity in --json", () => {
    const document = JSON.parse(reportJson(buildReport(facts())));

    expect(document.warnings).toBe(1);
    expect(document.areas[3].problems[0].severity).toBe("warning");
  });
});

describe("doctor: a program installed on PATH but not registered", () => {
  const unregistered: UnregisteredProgram = {
    kind: "sensor",
    program: "recognizer-sense-stray",
    path: "/bin/recognizer-sense-stray",
    installLine: "brew install recognizer-sense-stray",
  };

  it("is a warning in its kind's area with its install line, so the report is ok", () => {
    const report = buildReport(
      facts({
        registered: [],
        plugins: () => [],
        unregisteredPrograms: [unregistered],
      }),
    );
    const sensors = report.areas.find((one) => one.name === "sensors");

    expect(report.ok).toBe(true);
    expect(sensors?.problems).toHaveLength(1);
    expect(sensors?.problems[0]).toMatchObject({
      code: "unregistered-program",
      subject: "recognizer-sense-stray",
      severity: "warning",
    });
    expect(JSON.stringify(sensors?.problems[0])).toContain(
      "brew install recognizer-sense-stray",
    );
  });
});

describe("ScannerDiagnosis.problems", () => {
  it("reports a previous-protocol scanner as a warning with its install line", () => {
    const scanner = new InstalledPlugin({
      kind: "scanner",
      name: "python",
      command: "/bin/recognizer-scan-python",
      judgement: "previous",
      schema: "undeclared" as const,
      manifest: manifestFor("scanner", "python", {
        protocol: 1,
        install: "get it",
        languages: [
          {
            name: "python",
            extensions: [".py"],
            files: [],
            skip: {},
          },
        ],
      }) as unknown as Manifest,
    });
    const [problem] = scannerProblems(
      ["python"],
      [scanner],
      {},
      {
        "recognizer-scan-python": "recorded line",
      },
    );

    expect(problem).toMatchObject({
      code: "plugin-protocol",
      severity: "warning",
    });
    expect(problem?.fix.text).toBe("recorded line");
  });
});

describe("ScannerDiagnosis.problems and the scan schema", () => {
  function scanner(schema: InstalledPlugin["schema"], declared?: number) {
    return new InstalledPlugin({
      kind: "scanner",
      name: "python",
      command: "/bin/recognizer-scan-python",
      judgement: "current",
      schema,
      manifest: manifestFor("scanner", "python", {
        install: "get it",
        scan_schema_version: declared,
        languages: [
          { name: "python", extensions: [".py"], files: [], skip: {} },
        ],
      }) as unknown as Manifest,
    });
  }

  it("gives a newer scanner the cask fix", () => {
    const found = scannerProblems(["python"], [scanner("newer", 8)], {}, {});

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      code: "plugin-scan-schema",
      severity: "problem",
    });
    expect(found[0]?.fix.text).toBe(
      "brew upgrade --cask kenmclennan/tap/recognizer",
    );
  });

  it("gives a broken scanner its recorded install line", () => {
    const found = scannerProblems(
      ["python"],
      [scanner("broken", 6)],
      {},
      { "recognizer-scan-python": "recorded line" },
    );

    expect(found[0]?.fix.text).toBe("recorded line");
    expect(found[0]?.line).toContain("recorded line");
  });

  it.each(["older", "undeclared", "current"] as const)(
    "raises nothing for a %s scanner",
    (schema) => {
      expect(scannerProblems(["python"], [scanner(schema, 7)], {}, {})).toEqual(
        [],
      );
    },
  );
});

describe("DeclaredSettings.problems", () => {
  const declared = [
    { key: "threshold", type: "number", exclusiveMinimum: 0 },
    { key: "mode", type: "enum", values: ["a", "b"] },
    { key: "limit", type: "integer", minimum: 1, maximum: 5 },
    { key: "on", type: "boolean" },
    { key: "<metric>.above", type: "number" },
  ];

  it.each([
    [{ threshold: 0 }, "threshold"],
    [{ threshold: "x" }, "threshold"],
    [{ mode: "c" }, "mode"],
    [{ limit: 6 }, "limit"],
    [{ limit: 0 }, "limit"],
    [{ limit: 1.5 }, "limit"],
    [{ on: "yes" }, "on"],
    [{ unknown: 1 }, "unknown"],
    [{ complexity: { below: 1 } }, "complexity.below"],
  ])("reports %j naming %s", (settings, key) => {
    const found = new DeclaredSettings(declared).problems("s", settings);

    expect(found).toHaveLength(1);
    expect(found[0]?.line).toContain(key);
  });

  it.each([
    { threshold: 0.5 },
    { mode: "a" },
    { limit: 5 },
    { on: false },
    { complexity: { above: 3 }, size: { above: 9 } },
  ])("accepts %j", (settings) => {
    expect(new DeclaredSettings(declared).problems("s", settings)).toEqual([]);
  });
});
