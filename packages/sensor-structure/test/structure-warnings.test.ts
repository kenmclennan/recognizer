import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  File,
  PluginName,
  principleOf,
  Repository,
  type StructureSettings,
} from "@recognizer/core";
import {
  functionLength,
  parsePolicy,
  validateScan as validateDocument,
} from "recognizer";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../../cli/src/config-parse.js";
import { InputError } from "../../cli/src/errors.js";
import { PolicyProblems } from "../../cli/src/policy-problems.js";
import { resolveStructureSettings } from "../../cli/src/structure-sensor.js";
import { REPO } from "../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { repositoryFrom } from "../../cli/test/repository-from.js";
import { documentOf, scanOf } from "../../cli/test/scan-of.js";
import { LongFunctionFindings } from "../src/domain/measurement/structure/long-function-findings.value-object.js";
import { OrphanFindings } from "../src/domain/measurement/structure/orphan-findings.value-object.js";
import { PrivateImportFindings } from "../src/domain/measurement/structure/private-import-findings.value-object.js";
import { SettingsDescription } from "../src/domain/measurement/structure/settings-description.value-object.js";
import { StructureSensing } from "../src/domain/measurement/structure/structure-sensing.value-object.js";
import { UnusedExportFindings } from "../src/domain/measurement/structure/unused-export-findings.value-object.js";
import {
  scanOf as foldersOf,
  WORKED,
  WORKED_EDGES,
} from "./folder-fixtures.js";

const validateScan = (document: unknown) =>
  repositoryFrom(validateDocument(document));

const CONTEXT = {
  sensor: PluginName.of("structure"),
  commit: "abc",
  modified: false,
};

function ids(findings: readonly { id: string }[]) {
  return findings.map((finding) => finding.id);
}

describe("orphan", () => {
  const orphans = (
    modules: string[],
    entryPoints: string[] = [],
    policy: string | null = null,
    edges: [string, string][] = [],
  ) =>
    ids(
      new OrphanFindings(
        scanOf(edges, modules),
        policy === null ? null : parsePolicy(policy),
        BEHAVIOUR,
      ).warnings(entryPoints, []),
    );

  it("reports a plain file nothing imports", () => {
    expect(orphans(["app/plain.py"])).toEqual(["orphan:app/plain.py"]);
  });

  it("skips a file the scan flags as an entry point", () => {
    const flagged = new OrphanFindings(
      scanOf([], ["app/run.py", "app/plain.py"], ["app/run.py"]),
      null,
      BEHAVIOUR,
    ).warnings([], []);
    const unflagged = new OrphanFindings(
      scanOf([], ["app/run.py"]),
      null,
      BEHAVIOUR,
    ).warnings([], []);

    expect(ids(flagged)).toEqual(["orphan:app/plain.py"]);
    expect(ids(unflagged)).toEqual(["orphan:app/run.py"]);
  });

  it("still exempts configured globs and policy entry beside a flag", () => {
    expect(
      orphans(
        ["app/run.py", "cli/x.py", "app/lit.py"],
        ["cli/**"],
        "entry:\n  - app/lit.py\n",
      ),
    ).toEqual(["orphan:app/run.py"]);
  });

  it("describes the finding", () => {
    const [finding] = new OrphanFindings(
      scanOf([], ["app/plain.py"]),
      null,
      BEHAVIOUR,
    ).warnings([], []);

    expect(finding?.toFinding()).toMatchObject({
      kind: "orphan",
      severity: "warning",
      ...principleOf("dead-code"),
      fixPattern: "remove-or-wire-orphan",
      summary:
        "app/plain.py is imported by no file and is not an entry point; a library can list its public API in warnings.orphan.entry_points",
      files: ["app/plain.py"],
    });
  });

  it("entry paths are never orphans", () => {
    const entry = "entry:\n  - app/cli.py\n  - app/jobs/**\n";

    expect(
      orphans(["app/cli.py", "app/jobs/nightly.py", "app/other.py"], [], entry),
    ).toEqual(["orphan:app/other.py"]);
    expect(
      orphans(["app/cli.py", "app/jobs/nightly.py", "app/other.py"], [], null),
    ).toEqual([
      "orphan:app/cli.py",
      "orphan:app/jobs/nightly.py",
      "orphan:app/other.py",
    ]);
  });

  it.each([
    "app/test_x.py",
    "app/x_test.py",
    "app/conftest.py",
    "app/x.test.ts",
    "app/x.spec.tsx",
    "tests/helper.py",
    "app/__tests__/helper.ts",
    "app/FooTest.kt",
    "app/FooTests.kt",
  ])("exempts the test file %s", (id) => {
    expect(orphans([id])).toEqual([]);
  });

  it.each([
    "app/index.ts",
    "app/__init__.py",
    "app/main.py",
    "app/mod.rs",
    "app/lib.rs",
    "app/main",
  ])("reports the former index-like file %s as an orphan", (id) => {
    expect(orphans([id])).toEqual([`orphan:${id}`]);
  });

  it("reports an index file next to an exempt one and keeps the hint", () => {
    expect(orphans(["app/index.ts", "app/other.py"], ["app/other.py"])).toEqual(
      ["orphan:app/index.ts"],
    );
    expect(
      new OrphanFindings(
        scanOf([], ["app/index.ts"]),
        null,
        BEHAVIOUR,
      ).warnings([], [])[0]?.summary,
    ).toMatch(/entry_points$/);
  });

  it("exempts a file matched by an entry_points glob", () => {
    expect(
      orphans(["scripts/run.mjs", "app/other.py"], ["scripts/**"]),
    ).toEqual(["orphan:app/other.py"]);
  });

  it("reports a file imported only by itself", () => {
    expect(orphans(["a.py"], [], null, [["a.py", "a.py"]])).toEqual([
      "orphan:a.py",
    ]);
  });

  it("reports a file whose only importer is ignored", () => {
    expect(
      orphans(["vendor/v.py", "lib2/x.py"], [], "ignore: [vendor/**]\n", [
        ["vendor/v.py", "lib2/x.py"],
      ]),
    ).toEqual(["orphan:lib2/x.py"]);
  });
});

describe("orphan actual_of", () => {
  const scanWith = (
    edges: [string, string][],
    modules: string[],
    actualOf: Record<string, string[]>,
  ) => {
    const base = documentOf(edges, modules);

    return repositoryFrom({
      ...base,
      modules: base.modules.map((module) =>
        actualOf[module.id] === undefined
          ? module
          : { ...module, actual_of: actualOf[module.id] },
      ),
    });
  };
  const orphansOf = (
    edges: [string, string][],
    modules: string[],
    actualOf: Record<string, string[]>,
    policy: string | null = null,
  ) =>
    ids(
      new OrphanFindings(
        scanWith(edges, modules, actualOf),
        policy === null ? null : parsePolicy(policy),
        BEHAVIOUR,
      ).warnings([], []),
    );

  it("reaches an actual file whose expect file is imported", () => {
    expect(
      orphansOf([["u.kt", "c.kt"]], ["u.kt", "c.kt", "j.kt"], {
        "j.kt": ["c.kt"],
      }),
    ).toEqual(["orphan:u.kt"]);
  });

  it("reports an actual file and its expect file when nothing imports the expect file", () => {
    expect(orphansOf([], ["c.kt", "j.kt"], { "j.kt": ["c.kt"] })).toEqual([
      "orphan:c.kt",
      "orphan:j.kt",
    ]);
  });

  it("passes reachability down a chain of actuals", () => {
    expect(
      orphansOf([["u.kt", "c.kt"]], ["u.kt", "a.kt", "b.kt", "c.kt"], {
        "a.kt": ["b.kt"],
        "b.kt": ["c.kt"],
      }),
    ).toEqual(["orphan:u.kt"]);
  });

  it("reaches nothing through an id absent from the scan", () => {
    expect(orphansOf([], ["j.kt"], { "j.kt": ["gone.kt"] })).toEqual([
      "orphan:j.kt",
    ]);
  });

  it("reaches nothing through a policy-ignored expect file", () => {
    expect(
      orphansOf(
        [["u.kt", "vendor/c.kt"]],
        ["u.kt", "vendor/c.kt", "j.kt"],
        { "j.kt": ["vendor/c.kt"] },
        "ignore: [vendor/**]\n",
      ),
    ).toEqual(["orphan:j.kt", "orphan:u.kt"]);
  });

  it("gives today's orphans for a scan without actual_of", () => {
    expect(orphansOf([], ["c.kt", "j.kt"], {})).toEqual([
      "orphan:c.kt",
      "orphan:j.kt",
    ]);
  });

  it("reaches an actual file when one of two expect files is imported", () => {
    expect(
      orphansOf([["u.kt", "c1.kt"]], ["u.kt", "c1.kt", "c2.kt", "j.kt"], {
        "j.kt": ["c1.kt", "c2.kt"],
      }),
    ).toEqual(["orphan:c2.kt", "orphan:u.kt"]);
  });

  it("reports an actual file whose two expect files are both unreached", () => {
    expect(
      orphansOf([], ["c1.kt", "c2.kt", "j.kt"], {
        "j.kt": ["c1.kt", "c2.kt"],
      }),
    ).toContain("orphan:j.kt");
  });

  it("ends the summary of every orphan with the library hint", () => {
    const kt = new OrphanFindings(
      scanOf([], ["a/M.kt", "a/N.cs", "a/p.py"]),
      null,
      BEHAVIOUR,
    ).warnings([], []);
    const hint =
      "; a library can list its public API in warnings.orphan.entry_points";

    expect(kt.map((finding) => finding.summary)).toEqual([
      `a/M.kt is imported by no file and is not an entry point${hint}`,
      `a/N.cs is imported by no file and is not an entry point${hint}`,
      `a/p.py is imported by no file and is not an entry point${hint}`,
    ]);
  });
});

describe("orphan over Kotlin dependency injection", () => {
  type Edge = [string, string, "depends" | "implements" | "inherits"];

  const injected = (
    edges: Edge[],
    modules: Record<string, string[] | undefined>,
    language = "kotlin",
  ) => {
    const base = documentOf(
      edges.map(([from, to]) => [from, to] as [string, string]),
      Object.keys(modules),
    );

    return repositoryFrom({
      ...base,
      modules: base.modules.map((module) => {
        const annotations = modules[module.id];

        return {
          ...module,
          language,
          ...(annotations === undefined ? {} : { annotations }),
        };
      }),
      edges: base.edges.map((edge, index) => ({
        ...edge,
        kind: (edges[index] as Edge)[2],
      })),
    });
  };

  const orphans = (
    scan: ReturnType<typeof injected>,
    annotations: string[] = [],
  ) => ids(new OrphanFindings(scan, null, BEHAVIOUR).warnings([], annotations));

  const WIRED: Edge[] = [
    ["UserController.kt", "GetUserPort.kt", "depends"],
    ["GetUserUseCase.kt", "GetUserPort.kt", "depends"],
    ["GetUserUseCase.kt", "GetUserPort.kt", "implements"],
  ];

  it("reports exactly the stray class beside an injected port and its implementer", () => {
    const scan = injected(WIRED, {
      "UserController.kt": ["Controller"],
      "GetUserPort.kt": undefined,
      "GetUserUseCase.kt": undefined,
      "Stray.kt": undefined,
    });
    const flagged = Repository.of({
      ...scan,
      files: scan.files.map((file) =>
        file.path === "UserController.kt"
          ? new File({ ...file, entryPoint: true })
          : file,
      ),
    });

    expect(orphans(flagged)).toEqual(["orphan:Stray.kt"]);
  });

  it("still reports an implementer of a port nothing reachable uses", () => {
    const scan = injected(WIRED.slice(1), {
      "GetUserPort.kt": undefined,
      "GetUserUseCase.kt": undefined,
      "Stray.kt": undefined,
    });

    expect(scan.files.map((file) => file.path)).toContain("GetUserPort.kt");
    expect(orphans(scan)).toEqual([
      "orphan:GetUserPort.kt",
      "orphan:GetUserUseCase.kt",
      "orphan:Stray.kt",
    ]);
  });

  it("uses a config-added annotation as an entry point", () => {
    const scan = injected([], { "Handler.kt": ["Handler"] });

    expect(orphans(scan)).toEqual(["orphan:Handler.kt"]);
    expect(orphans(scan, ["Handler"])).toEqual([]);
  });

  it("keeps a base used by a reached Kotlin subtype", () => {
    const scan = injected(
      [
        ["Main.kt", "Impl.kt", "depends"],
        ["Impl.kt", "Base.kt", "inherits"],
      ],
      { "Main.kt": undefined, "Impl.kt": undefined, "Base.kt": undefined },
    );

    expect(orphans(scan)).toEqual(["orphan:Main.kt"]);
  });

  it("reports exactly the unreached pair beside a reached port with two implementers", () => {
    const scan = injected(
      [
        ["C.kt", "PortA.kt", "depends"],
        ["ImplA1.kt", "PortA.kt", "implements"],
        ["ImplA2.kt", "PortA.kt", "implements"],
        ["ImplB.kt", "PortB.kt", "implements"],
      ],
      {
        "C.kt": ["Controller"],
        "PortA.kt": undefined,
        "ImplA1.kt": undefined,
        "ImplA2.kt": undefined,
        "PortB.kt": undefined,
        "ImplB.kt": undefined,
      },
    );
    const flagged = Repository.of({
      ...scan,
      files: scan.files.map((file) =>
        file.path === "C.kt" ? new File({ ...file, entryPoint: true }) : file,
      ),
    });

    expect(orphans(flagged)).toEqual(["orphan:ImplB.kt", "orphan:PortB.kt"]);
  });

  it("does not apply the downward rule to a python implementer", () => {
    const scan = injected(
      [
        ["main.py", "base.py", "depends"],
        ["sub.py", "base.py", "implements"],
      ],
      { "main.py": undefined, "base.py": undefined, "sub.py": undefined },
      "python",
    );

    expect(orphans(scan)).toEqual(["orphan:main.py", "orphan:sub.py"]);
  });
});

describe("structure settings", () => {
  const config = (yaml: string) => parseConfig(yaml);

  it("defaults every switch on with no entry points", () => {
    expect(resolveStructureSettings(null)).toEqual(DEFAULT_STRUCTURE_SETTINGS);
    expect(DEFAULT_STRUCTURE_SETTINGS.entry_points).toEqual([]);
    expect(
      resolveStructureSettings(config("sensors:\n  structure: off\n")),
    ).toEqual(DEFAULT_STRUCTURE_SETTINGS);
  });

  it("reads warnings.orphan as a boolean or an object", () => {
    const resolve = (orphan: string) =>
      resolveStructureSettings(
        config(
          `sensors:\n  structure:\n    warnings:\n      orphan: ${orphan}\n`,
        ),
      ) as StructureSettings;

    expect(resolve("true")).toMatchObject({
      entry_points: [],
      entry_annotations: [],
      warnings: { orphan: true },
    });
    expect(resolve("false")).toMatchObject({
      entry_points: [],
      entry_annotations: [],
      warnings: { orphan: false },
    });
    expect(resolve("{ entry_points: [scripts/**] }")).toMatchObject({
      entry_points: ["scripts/**"],
      warnings: { orphan: true },
    });
  });

  it("accepts entry_annotations alone", () => {
    const resolved = resolveStructureSettings(
      config(
        "sensors:\n  structure:\n    warnings:\n      orphan: { entry_annotations: [UseCase] }\n",
      ),
    ) as StructureSettings;

    expect(resolved.entry_annotations).toEqual(["UseCase"]);
    expect(resolved.entry_points).toEqual([]);
    expect(resolved.warnings.orphan).toBe(true);
  });

  it("rejects an empty entry annotation", () => {
    const read = (path: string) =>
      readFileSync(join(REPO, "schema/config-examples", path), "utf8");

    expect(() =>
      parseConfig(read("invalid/sensors-orphan-bad-entry-annotations.yaml")),
    ).toThrow(InputError);
  });

  it("records settings in key order", () => {
    const { document } = new StructureSensing(
      scanOf([], ["a.py"]),
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(JSON.stringify(document.settings)).toBe(
      '{"entry_points":[],"entry_annotations":[],"warnings":{"cycle":true,"orphan":true,"unused_exports":false,"private_imports":true,"long_function":true,"complexity":true},"long_function_limit":20}',
    );
    expect(document.sensor.version).toBe("23");
  });

  it("describes the settings with and without entry points", () => {
    const base =
      "cycle on, orphan on, unused_exports off, private_imports on, long_function on, long_function_limit 20, complexity on, complexity_limit 10";

    expect(new SettingsDescription(DEFAULT_STRUCTURE_SETTINGS).text()).toBe(
      base,
    );
    expect(
      new SettingsDescription({
        ...DEFAULT_STRUCTURE_SETTINGS,
        entry_points: ["a", "b"],
      }).text(),
    ).toBe(`${base}, entry_points 2`);
  });

  it.each([["orphan", "orphan:"]] as const)(
    "switching %s off removes only its kind",
    (name, prefix) => {
      const scan = scanOf(
        [
          ["a/x.py", "b/y.py"],
          ["b/y.py", "a/x.py"],
        ],
        ["c/lonely.py"],
      );
      const policy = parsePolicy("forbid:\n  - a/** -> gone/**\n");
      const run = (settings: StructureSettings) =>
        ids(
          new StructureSensing(scan, policy, settings, BEHAVIOUR).sense(CONTEXT)
            .document.findings,
        );
      const all = run(DEFAULT_STRUCTURE_SETTINGS);
      const off = run({
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: { ...DEFAULT_STRUCTURE_SETTINGS.warnings, [name]: false },
      });

      expect(all.filter((id) => id.startsWith(prefix)).length).toBeGreaterThan(
        0,
      );
      expect(off).toEqual(all.filter((id) => !id.startsWith(prefix)));
    },
  );
});

describe("the config examples", () => {
  it("accepts the orphan object and rejects an empty glob", () => {
    const read = (path: string) =>
      readFileSync(join(REPO, "schema/config-examples", path), "utf8");

    expect(() => parseConfig(read("valid/sensors.yaml"))).not.toThrow();
    expect(() =>
      parseConfig(read("invalid/sensors-orphan-bad-entry-points.yaml")),
    ).toThrow(InputError);
    expect(() =>
      parseConfig(
        "sensors:\n  structure:\n    warnings:\n      orphan: { extra: 1 }\n",
      ),
    ).toThrow(InputError);
  });
});

describe("an empty config section", () => {
  it.each([
    ["sensors.structure", "sensors:\n  structure:\n"],
    ["sensors", "sensors:\n"],
    ["tests", "tests:\n"],
  ])("names %s and says to delete it or give it settings", (name, text) => {
    expect(() => parseConfig(text)).toThrow(InputError);
    expect(() => parseConfig(text)).toThrow(
      new RegExp(
        `config ${name} is empty: delete the section or give it settings`,
      ),
    );
  });

  it("refuses an empty sensors.structure.warnings through the config schema", () => {
    expect(() =>
      parseConfig("sensors:\n  structure:\n    warnings:\n"),
    ).toThrow(/config\/sensors\/structure\/warnings must be object/);
  });

  it("names an unknown structure key", () => {
    expect(() => parseConfig("sensors:\n  structure:\n    bogus: 1\n")).toThrow(
      /bogus/,
    );
  });
});

describe("the removed hub keys", () => {
  it.each([
    ["hub_threshold", "sensors:\n  structure:\n    hub_threshold: 6\n"],
    ["hub_threshold", "sensors:\n  structure:\n    hub_threshold: 0\n"],
    ["hub", "sensors:\n  structure:\n    warnings:\n      hub: true\n"],
    ["hub", "sensors:\n  structure:\n    warnings:\n      hub: false\n"],
  ])("refuses %s in %j and says it was removed", (key, text) => {
    expect(() => parseConfig(text)).toThrow(InputError);
    expect(() => parseConfig(text)).toThrow(
      new RegExp(`structure/(warnings/)?${key} was removed`),
    );
  });

  it("carries neither key in the defaults, the description or the document", () => {
    const { document } = new StructureSensing(
      scanOf([], ["a.py"]),
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const settings = document.settings as {
      warnings: Record<string, unknown>;
    };

    expect(Object.keys(settings)[0]).toBe("entry_points");
    expect(Object.keys(settings.warnings)).toEqual([
      "cycle",
      "orphan",
      "unused_exports",
      "private_imports",
      "long_function",
      "complexity",
    ]);
    expect(
      JSON.stringify([
        DEFAULT_STRUCTURE_SETTINGS,
        new SettingsDescription(DEFAULT_STRUCTURE_SETTINGS).text(),
        settings,
      ]),
    ).not.toMatch(/hub/);
  });
});

describe("the removed folder_cycle warning", () => {
  it.each(["true", "false"])(
    "refuses a config that sets folder_cycle: %s and says it was removed",
    (value) => {
      const text = `sensors:\n  structure:\n    warnings:\n      folder_cycle: ${value}\n`;

      expect(() => parseConfig(text)).toThrow(InputError);
      expect(() => parseConfig(text)).toThrow(/folder_cycle was removed/);
    },
  );

  it("still refuses an unrelated unknown warning with the generic message", () => {
    const text =
      "sensors:\n  structure:\n    warnings:\n      not_a_warning: true\n";

    expect(() => parseConfig(text)).toThrow(InputError);
    expect(() => parseConfig(text)).not.toThrow(/was removed/);
    expect(() => parseConfig(text)).toThrow(/must NOT have additional/);
  });
});

describe("the removed policy_drift warning", () => {
  it.each(["true", "false"])(
    "refuses a config that sets policy_drift: %s and says it was removed",
    (value) => {
      const text = `sensors:\n  structure:\n    warnings:\n      policy_drift: ${value}\n`;

      expect(() => parseConfig(text)).toThrow(InputError);
      expect(() => parseConfig(text)).toThrow(/policy_drift was removed/);
    },
  );

  it("still refuses an unrelated unknown warning with the generic message", () => {
    const text =
      "sensors:\n  structure:\n    warnings:\n      not_a_warning: true\n";

    expect(() => parseConfig(text)).toThrow(/must NOT have additional/);
  });

  it("raises no policy_drift finding and records no such setting", () => {
    const scan = scanOf(
      [],
      ["app/domain/a.py", "app/misc/m.py"],
      ["app/domain/a.py", "app/misc/m.py"],
    );
    const policy = parsePolicy("entry:\n  - app/domain/**\n  - app/ports/**\n");
    const { document } = new StructureSensing(
      scan,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const warnings = (document.settings as { warnings: object }).warnings;

    expect(new PolicyProblems(scan, policy).found().length).toBeGreaterThan(0);
    expect(
      document.findings.filter(
        (finding) =>
          finding.kind.startsWith("policy_drift") ||
          finding.id.startsWith("policy_drift"),
      ),
    ).toEqual([]);
    expect(Object.keys(warnings)).not.toContain("policy_drift");
  });
});

describe("the removed structure keys", () => {
  it.each([
    "sensors:\n  structure:\n    distance_threshold: 0.4\n",
    "sensors:\n  structure:\n    distance_threshold: 1.5\n",
    "sensors:\n  structure:\n    distance_threshold: 0.9\n",
  ])("refuses %j and says distance_threshold was removed", (text) => {
    expect(() => parseConfig(text)).toThrow(InputError);
    expect(() => parseConfig(text)).toThrow(/distance_threshold was removed/);
  });

  it.each(["true", "false", "1"])(
    "refuses warnings.stable_abstractions: %s and says it was removed",
    (value) => {
      const text = `sensors:\n  structure:\n    warnings:\n      stable_abstractions: ${value}\n`;

      expect(() => parseConfig(text)).toThrow(InputError);
      expect(() => parseConfig(text)).toThrow(
        /stable_abstractions was removed/,
      );
    },
  );
});

describe("fixtures/check-warnings", () => {
  it("yields exactly the four orphans", () => {
    const dir = join(REPO, "fixtures/check-warnings");
    const scan = validateScan(
      JSON.parse(readFileSync(join(dir, "scan.json"), "utf8")),
    );
    const policy = parsePolicy(
      readFileSync(join(dir, ".recognizer/policy.yaml"), "utf8"),
    );
    const { document } = new StructureSensing(
      scan,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const found = ids(document.findings).filter((id) =>
      id.startsWith("orphan:"),
    );

    expect(found).toEqual([
      "orphan:app/adapters/audit.py",
      "orphan:app/adapters/clock.py",
      "orphan:app/adapters/sql.py",
      "orphan:app/application/report.py",
    ]);
  });
});

describe("retired stable_abstractions finding", () => {
  const scan = foldersOf(WORKED, WORKED_EDGES);

  it("reports none on the worked example and keeps the folder numbers", () => {
    const { document, folder_metrics } = new StructureSensing(
      scan,
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(
      document.findings.filter(
        (finding) => finding.kind === "stable_abstractions",
      ),
    ).toEqual([]);
    expect(
      folder_metrics.find((row) => row.id === "app/contracts"),
    ).toMatchObject({ abstractness: 1, instability: null, distance: null });
    expect(
      folder_metrics.filter((row) => (row.distance ?? 0) > 0.3).length,
    ).toBeGreaterThan(0);
  });
});

describe("switches for the package metric warnings", () => {
  const scan = foldersOf(
    [
      { id: "a/x.ts" },
      { id: "a/x2.ts" },
      { id: "b/y.ts" },
      { id: "c/z.ts" },
      { id: "d/w.ts" },
    ],
    [
      ["a/x.ts", "b/y.ts"],
      ["b/y.ts", "c/z.ts"],
      ["c/z.ts", "a/x.ts"],
      ["a/x2.ts", "d/w.ts"],
    ],
  );

  const run = (on: boolean) =>
    new StructureSensing(
      scan,
      null,
      {
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          cycle: on,
          orphan: on,
          unused_exports: false,
          private_imports: true,
          long_function: true,
          complexity: false,
        },
      },
      BEHAVIOUR,
    ).sense(CONTEXT);

  it("keeps folder metrics whatever the switches say", () => {
    const both = run(true);
    const none = run(false);

    expect(none.document.findings).toEqual([]);
    expect(none.folder_metrics).toEqual(both.folder_metrics);
    expect(both.folder_metrics.map((row) => row.id)).toEqual(
      [...both.folder_metrics.map((row) => row.id)].sort(),
    );
  });
});

describe("the removed stable dependencies keys", () => {
  it.each([
    ["instability_gap", "sensors:\n  structure:\n    instability_gap: 0.3\n"],
    ["instability_gap", "sensors:\n  structure:\n    instability_gap: 1.5\n"],
    [
      "composition_roots",
      "sensors:\n  structure:\n    composition_roots: [cmd]\n",
    ],
    [
      "composition_roots",
      "sensors:\n  structure:\n    composition_roots: ['']\n",
    ],
    [
      "stable_dependencies",
      "sensors:\n  structure:\n    warnings:\n      stable_dependencies: true\n",
    ],
    [
      "stable_dependencies",
      "sensors:\n  structure:\n    warnings:\n      stable_dependencies: false\n",
    ],
  ])("refuses %s in %j and says it was removed", (key, text) => {
    expect(() => parseConfig(text)).toThrow(InputError);
    expect(() => parseConfig(text)).toThrow(
      new RegExp(`structure/(warnings/)?${key} was removed`),
    );
  });

  it.each([
    "sensors-retired-instability-gap.yaml",
    "sensors-retired-composition-roots.yaml",
    "sensors-retired-stable-dependencies.yaml",
    "sensors-retired-hub-threshold.yaml",
    "sensors-retired-hub.yaml",
  ])("refuses the example %s as removed", (name) => {
    const text = readFileSync(
      join(REPO, "schema/config-examples/invalid", name),
      "utf8",
    );

    expect(() => parseConfig(text)).toThrow(/was removed/);
  });

  it("carries none of the three in the defaults, the description or the document", () => {
    const { document } = new StructureSensing(
      scanOf([], ["a.py"]),
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const settings = document.settings as Record<string, unknown>;
    const text = JSON.stringify([
      DEFAULT_STRUCTURE_SETTINGS,
      new SettingsDescription(DEFAULT_STRUCTURE_SETTINGS).text(),
      settings,
    ]);

    expect(Object.keys(settings)[0]).toBe("entry_points");
    expect(text).not.toMatch(
      /instability_gap|composition_roots|stable_dependencies/,
    );
  });
});

describe("real committed content", () => {
  it("measures fixtures/check-warnings", () => {
    const dir = join(REPO, "fixtures", "check-warnings");
    const scan = validateScan(
      JSON.parse(readFileSync(join(dir, "scan.json"), "utf8")),
    );
    const policy = parsePolicy(
      readFileSync(join(dir, ".recognizer", "policy.yaml"), "utf8"),
    );
    const result = new StructureSensing(
      scan,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(
      result.folder_metrics.map(
        ({
          id,
          modules,
          afferent,
          efferent,
          instability,
          abstractness,
          distance,
        }) => ({
          id,
          modules,
          afferent,
          efferent,
          instability,
          abstractness,
          distance,
        }),
      ),
    ).toEqual([
      {
        id: "app/adapters",
        modules: 4,
        afferent: 1,
        efferent: 4,
        instability: 0.8,
        abstractness: null,
        distance: null,
      },
      {
        id: "app/application",
        modules: 2,
        afferent: 2,
        efferent: 1,
        instability: 0.3333,
        abstractness: null,
        distance: null,
      },
      {
        id: "app/domain",
        modules: 2,
        afferent: 1,
        efferent: 1,
        instability: 0.5,
        abstractness: null,
        distance: null,
      },
      {
        id: "app/ports",
        modules: 1,
        afferent: 3,
        efferent: 0,
        instability: 0,
        abstractness: null,
        distance: null,
      },
    ]);

    expect(
      ids(result.document.findings).filter((id) => id.startsWith("stable_")),
    ).toEqual([]);
  });
});

interface UnusedModule {
  id: string;
  kind?: "module" | "package";
  exports?: string[];
  hidden?: string[];
  entry_point?: true;
  actual_of?: string[];
}

interface UnusedCall {
  from: string;
  to: string;
}

interface UnusedEdge {
  from: string;
  to: string;
  kind?: "depends" | "inherits" | "implements";
  names?: string[];
  to_member?: string;
}

function unusedScan(
  modules: UnusedModule[],
  edges: UnusedEdge[] = [],
  calls: UnusedCall[] = [],
  testImports: { from: string; to: string; names?: string[] }[] = [],
  language = "python",
) {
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
    modules: modules.map((module) => ({
      id: module.id,
      language,
      kind: module.kind ?? "module",
      ...(module.entry_point === true ? { entry_point: true } : {}),
      ...(module.actual_of === undefined
        ? {}
        : { actual_of: module.actual_of }),
      members: [
        ...(module.exports ?? []).map((name, index) => ({
          name,
          kind: "function",
          exported: true,
          line: 10 + index,
        })),
        ...(module.hidden ?? []).map((name) => ({
          name,
          kind: "function",
          exported: false,
          line: 1,
        })),
      ],
    })),
    edges: edges.map((edge, index) => ({
      from: edge.from,
      to: edge.to,
      kind: edge.kind ?? "depends",
      line: index + 1,
      ...(edge.names === undefined ? {} : { names: edge.names }),
      ...(edge.to_member === undefined
        ? {}
        : { member: "Sub", to_member: edge.to_member }),
    })),
    ...(calls.length === 0
      ? {}
      : {
          calls: calls.map((call, index) => ({
            ...call,
            line: index + 1,
            how: "call",
          })),
        }),
    ...(testImports.length === 0 ? {} : { test_imports: testImports }),
    foreign: [],
  });
}

function unusedOf(
  modules: UnusedModule[],
  edges: UnusedEdge[] = [],
  entryPoints: string[] = [],
  policyYaml: string | null = null,
  calls: UnusedCall[] = [],
) {
  const found = new UnusedExportFindings(
    unusedScan(modules, edges, calls),
    policyYaml === null ? null : parsePolicy(policyYaml),
    BEHAVIOUR,
  ).warnings(entryPoints);

  return Object.fromEntries(
    found.map((finding) => [
      finding.files[0],
      (finding.members ?? []).map((member) => member.name),
    ]),
  );
}

const HINT =
  "; a library can list its public API in warnings.orphan.entry_points";

function unusedWithTests(
  exports: string[],
  testImports: { from: string; to: string; names?: string[] }[],
  id = "a/m.py",
  language = "python",
) {
  const found = new UnusedExportFindings(
    unusedScan([{ id, exports }], [], [], testImports, language),
    null,
    BEHAVIOUR,
  ).warnings([]);

  return found[0] as NonNullable<(typeof found)[number]>;
}

describe("unused_exports test-only names", () => {
  const imp = (from: string, names?: string[]) => ({
    from,
    to: "a/m.py",
    ...(names === undefined ? {} : { names }),
  });

  it("marks only the names a test imports, with sorted test files", () => {
    const finding = unusedWithTests(
      ["a", "b", "c"],
      [imp("t/test_z.py", ["b"]), imp("t/test_a.py", ["b"])],
    );

    expect(finding.members).toEqual([
      { file: "a/m.py", name: "a", sourceFile: "a/m.py", lines: [10, 10] },
      {
        file: "a/m.py",
        name: "b",
        sourceFile: "a/m.py",
        lines: [11, 11],
        testFiles: ["t/test_a.py", "t/test_z.py"],
      },
      { file: "a/m.py", name: "c", sourceFile: "a/m.py", lines: [12, 12] },
    ]);
    expect(finding.summary).toBe(
      `a/m.py exports 3 names no other file imports: a, b, c; only tests import b (t/test_a.py, t/test_z.py), so if nothing outside the repository uses it, delete it with its tests${HINT}`,
    );
  });

  it("marks a dotted member through its leading segment", () => {
    const finding = unusedWithTests(["Foo.bar"], [imp("t/test_a.py", ["Foo"])]);

    expect(finding.members?.[0]?.testFiles).toEqual(["t/test_a.py"]);
    expect(finding.summary).toContain(
      "only tests import Foo.bar (t/test_a.py), so if nothing outside the repository uses it, delete it with its tests",
    );
  });

  it("marks nothing for a test record with no names", () => {
    const withTests = unusedWithTests(["a", "b"], [imp("t/test_a.py")]);
    const without = unusedWithTests(["a", "b"], []);

    expect(withTests).toEqual(without);
    expect(withTests.summary).toBe(
      "a/m.py exports 2 names no other file imports: a, b",
    );
  });

  it("leaves a name used by a non-test file unlisted even when a test imports it", () => {
    const found = new UnusedExportFindings(
      unusedScan(
        [
          { id: "a/m.py", exports: ["a", "b"] },
          { id: "a/user.py", exports: [] },
        ],
        [{ from: "a/user.py", to: "a/m.py", names: ["a"] }],
        [],
        [imp("t/test_a.py", ["a", "b"])],
      ),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(
      found[0]?.members?.map((member) => [member.name, member.testFiles]),
    ).toEqual([["b", ["t/test_a.py"]]]);
  });

  it("marks every name and uses plural wording", () => {
    const finding = unusedWithTests(
      ["a", "b"],
      [imp("t/test_a.py", ["a", "b"])],
    );

    expect(finding.summary).toBe(
      `a/m.py exports 2 names no other file imports: a, b; only tests import a, b (t/test_a.py), so if nothing outside the repository uses them, delete them with their tests${HINT}`,
    );
  });

  it.each([
    [1, "t/test_0.py"],
    [3, "t/test_0.py, t/test_1.py, t/test_2.py"],
    [4, "t/test_0.py, t/test_1.py, t/test_2.py and 1 more"],
    [5, "t/test_0.py, t/test_1.py, t/test_2.py and 2 more"],
  ])("shows at most three test files for %i files", (count, shown) => {
    const finding = unusedWithTests(
      ["a"],
      Array.from({ length: count }, (_, at) => imp(`t/test_${at}.py`, ["a"])),
    );

    expect(finding.summary).toContain(`only tests import a (${shown}), so`);
  });

  it("leaves a Kotlin file with no test imports unchanged", () => {
    const finding = unusedWithTests(["a"], [], "a/M.kt", "kotlin");

    expect(finding.summary).toBe(
      "a/M.kt exports 1 name no other file imports: a",
    );
  });

  it("derives the marked count from the committed TypeScript scan", () => {
    const scan = validateScan(
      JSON.parse(
        readFileSync(
          join(REPO, "fixtures/typescript/expected-scan.json"),
          "utf8",
        ),
      ),
    );
    const found = new UnusedExportFindings(scan, null, BEHAVIOUR).warnings([]);
    const members = found.flatMap((finding) => finding.members ?? []);
    const used = (name: string, names: readonly string[]) =>
      names.includes(name) || names.includes(name.split(".", 1)[0] as string);
    const expected = members.filter((member) =>
      (scan.testImports ?? []).some(
        (record) =>
          record.to === member.file && used(member.name, record.names ?? []),
      ),
    );

    expect(members.filter((member) => member.testFiles !== undefined)).toEqual(
      expected,
    );

    for (const member of members) {
      for (const file of member.testFiles ?? []) {
        expect(
          (scan.testImports ?? []).some(
            (record) =>
              record.from === file &&
              record.to === member.file &&
              used(member.name, record.names ?? []),
          ),
        ).toBe(true);
      }
    }
  });

  it("marks nothing over the committed Python scan", () => {
    const raw = JSON.parse(
      readFileSync(join(REPO, "fixtures/python/expected-scan.json"), "utf8"),
    );
    const { test_imports: _dropped, ...stripped } = raw;
    const withTests = new UnusedExportFindings(
      validateScan(raw),
      null,
      BEHAVIOUR,
    ).warnings([]);
    const without = new UnusedExportFindings(
      validateScan(stripped),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(withTests).toEqual(without);
  });
});

describe("unused_exports", () => {
  describe("actual files", () => {
    const expectFile = { id: "k/Expect.kt", exports: ["go", "helper"] };
    const actualFile = {
      id: "k/Expect.jvm.kt",
      exports: ["go"],
      actual_of: ["k/Expect.kt"],
    };

    it("clears an actual member whose expect member another member calls", () => {
      expect(
        unusedOf([expectFile, actualFile], [], [], null, [
          { from: "k/Expect.kt::helper", to: "k/Expect.kt::go" },
        ]),
      ).toEqual({ "k/Expect.kt": ["helper"] });
    });

    it("clears an actual member whose expect member an edge names", () => {
      expect(
        unusedOf(
          [expectFile, actualFile, { id: "k/User.kt", exports: ["u"] }],
          [{ from: "k/User.kt", to: "k/Expect.kt", names: ["go"] }],
        ),
      ).not.toHaveProperty("k/Expect.jvm.kt");
    });

    it("clears an actual file whose expect file is used whole", () => {
      expect(
        unusedOf(
          [expectFile, actualFile, { id: "k/User.kt", exports: ["u"] }],
          [{ from: "k/User.kt", to: "k/Expect.kt" }],
        ),
      ).not.toHaveProperty("k/Expect.jvm.kt");
    });

    it("reports an actual member whose expect member is only called recursively or not at all", () => {
      expect(
        unusedOf([expectFile, actualFile], [], [], null, [
          { from: "k/Expect.kt::go", to: "k/Expect.kt::go" },
        ]),
      ).toHaveProperty("k/Expect.jvm.kt", ["go"]);
      expect(unusedOf([expectFile, actualFile])).toHaveProperty(
        "k/Expect.jvm.kt",
        ["go"],
      );
    });

    it("keeps the names with no called counterpart in a mixed actual file", () => {
      const mixed = {
        id: "k/Expect.jvm.kt",
        exports: ["go", "helper", "extra"],
        actual_of: ["k/Expect.kt"],
      };

      expect(
        unusedOf([expectFile, mixed], [], [], null, [
          { from: "k/Expect.kt::other", to: "k/Expect.kt::go" },
        ]),
      ).toHaveProperty("k/Expect.jvm.kt", ["extra", "helper"]);
    });

    it("passes use down a chain and terminates on a cycle", () => {
      const middle = {
        id: "k/Expect.mid.kt",
        exports: ["go"],
        actual_of: ["k/Expect.kt"],
      };
      const leaf = {
        id: "k/Expect.leaf.kt",
        exports: ["go"],
        actual_of: ["k/Expect.mid.kt"],
      };
      const calls = [{ from: "k/Expect.kt::helper", to: "k/Expect.kt::go" }];

      expect(
        unusedOf([expectFile, middle, leaf], [], [], null, calls),
      ).not.toHaveProperty("k/Expect.leaf.kt");

      const cyclic = [
        { id: "k/A.kt", exports: ["go"], actual_of: ["k/B.kt"] },
        { id: "k/B.kt", exports: ["go"], actual_of: ["k/A.kt"] },
      ];

      expect(unusedOf(cyclic)).toEqual({
        "k/A.kt": ["go"],
        "k/B.kt": ["go"],
      });
    });

    it("counts nothing from an ignored or absent expect id", () => {
      const calls = [{ from: "k/Expect.kt::helper", to: "k/Expect.kt::go" }];

      expect(
        unusedOf(
          [expectFile, actualFile],
          [],
          [],
          "ignore:\n  - k/Expect.kt\n",
          calls,
        ),
      ).toHaveProperty("k/Expect.jvm.kt", ["go"]);
      expect(
        unusedOf(
          [{ ...actualFile, actual_of: ["k/Missing.kt"] }],
          [],
          [],
          null,
          [{ from: "k/Missing.kt::a", to: "k/Missing.kt::go" }],
        ),
      ).toHaveProperty("k/Expect.jvm.kt", ["go"]);
    });
  });

  describe("expect files", () => {
    const expectFile = { id: "k/Expect.kt", exports: ["go", "helper"] };
    const actualFile = {
      id: "k/Expect.jvm.kt",
      exports: ["go"],
      actual_of: ["k/Expect.kt"],
    };
    const called = [{ from: "k/Expect.kt::helper", to: "k/Expect.kt::go" }];

    it("clears an expect member called from another member of its own file", () => {
      expect(
        unusedOf([expectFile, actualFile], [], [], null, called),
      ).toHaveProperty("k/Expect.kt", ["helper"]);
    });

    it("reports an expect member with no call from another member or only a recursive call", () => {
      expect(unusedOf([expectFile, actualFile])).toHaveProperty("k/Expect.kt", [
        "go",
        "helper",
      ]);
      expect(
        unusedOf([expectFile, actualFile], [], [], null, [
          { from: "k/Expect.kt::go", to: "k/Expect.kt::go" },
        ]),
      ).toHaveProperty("k/Expect.kt", ["go", "helper"]);
    });

    it("keeps a called ordinary member with no same-named actual and drops a file with every name cleared", () => {
      const mixed = {
        id: "k/Expect.kt",
        exports: ["go", "plain"],
      };

      expect(
        unusedOf([mixed, actualFile], [], [], null, [
          { from: "k/Expect.kt::other", to: "k/Expect.kt::go" },
          { from: "k/Expect.kt::other", to: "k/Expect.kt::plain" },
        ]),
      ).toHaveProperty("k/Expect.kt", ["plain"]);

      const shared = { id: "k/Expect.kt", exports: ["go"] };

      expect(
        unusedOf([shared, actualFile], [], [], null, called),
      ).not.toHaveProperty("k/Expect.kt");
    });

    it("counts nothing from an ignored or absent actual file", () => {
      expect(
        unusedOf(
          [expectFile, actualFile],
          [],
          [],
          "ignore:\n  - k/Expect.jvm.kt\n",
          called,
        ),
      ).toHaveProperty("k/Expect.kt", ["go", "helper"]);
      expect(unusedOf([expectFile], [], [], null, called)).toHaveProperty(
        "k/Expect.kt",
        ["go", "helper"],
      );
    });

    it("clears the shared called members of an intermediate file and judges the rest as before", () => {
      const middle = {
        id: "k/Expect.mid.kt",
        exports: ["go", "other"],
        actual_of: ["k/Expect.kt"],
      };
      const leaf = {
        id: "k/Expect.leaf.kt",
        exports: ["go"],
        actual_of: ["k/Expect.mid.kt"],
      };

      expect(
        unusedOf([expectFile, middle, leaf], [], [], null, [
          { from: "k/Expect.kt::helper", to: "k/Expect.kt::go" },
          { from: "k/Expect.mid.kt::other", to: "k/Expect.mid.kt::go" },
        ]),
      ).toEqual({ "k/Expect.kt": ["helper"], "k/Expect.mid.kt": ["other"] });
    });
  });

  it("skips a flagged file and still lists an unflagged one", () => {
    expect(
      unusedOf([
        { id: "shop/run.py", exports: ["go"], entry_point: true },
        { id: "shop/lib2.py", exports: ["go"] },
      ]),
    ).toEqual({ "shop/lib2.py": ["go"] });
  });

  it("lists only the unused name of a partly used file", () => {
    const found = new UnusedExportFindings(
      unusedScan(
        [
          { id: "shop/a.py", exports: ["a", "b", "c"] },
          { id: "shop/b.py", exports: ["x"] },
        ],
        [
          { from: "shop/b.py", to: "shop/a.py", names: ["a"] },
          { from: "shop/b.py", to: "shop/a.py", names: ["b"] },
        ],
      ),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(ids(found)).toEqual([
      "unused_exports:shop/a.py",
      "unused_exports:shop/b.py",
    ]);
    expect(found[0]?.summary).toBe(
      "shop/a.py exports 1 name no other file imports: c",
    );
  });

  it("yields nothing when all are used and lists every name when none is", () => {
    expect(
      unusedOf(
        [
          { id: "shop/a.py", exports: ["a", "b", "c"] },
          { id: "shop/b.py", exports: ["x"] },
        ],
        [
          { from: "shop/x.py", to: "shop/a.py", names: ["a", "b", "c"] },
          { from: "shop/x.py", to: "shop/b.py", names: ["x"] },
        ],
      ),
    ).toEqual({});

    const [finding] = new UnusedExportFindings(
      unusedScan([{ id: "shop/a.py", exports: ["c", "a", "b"] }]),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(finding?.summary).toBe(
      "shop/a.py exports 3 names no other file imports: a, b, c",
    );
    expect(finding?.members?.map((member) => member.name)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it.each([[undefined], [[]]])(
    "treats a depends edge with names %j as using every export",
    (names) => {
      expect(
        unusedOf(
          [{ id: "shop/a.py", exports: ["a", "b"] }],
          [{ from: "shop/b.py", to: "shop/a.py", names }],
        ),
      ).toEqual({});
    },
  );

  it.each(["inherits", "implements"] as const)(
    "treats an %s edge as using its to_member",
    (kind) => {
      expect(
        unusedOf(
          [{ id: "shop/a.py", exports: ["Base", "Other"] }],
          [{ from: "shop/b.py", to: "shop/a.py", kind, to_member: "Base" }],
        ),
      ).toEqual({ "shop/a.py": ["Other"] });
    },
  );

  it("uses a dotted member through its leading segment", () => {
    expect(
      unusedOf(
        [
          {
            id: "app/domain",
            kind: "package",
            exports: ["Currency", "Currency.Companion", "Money"],
          },
        ],
        [{ from: "app/other", to: "app/domain", names: ["Currency"] }],
      ),
    ).toEqual({ "app/domain": ["Money"] });
  });

  it("ignores self and foreign edges and non-exported members", () => {
    expect(
      unusedOf(
        [
          { id: "shop/a.py", exports: ["a"], hidden: ["h"] },
          { id: "shop/b.py", hidden: ["g"] },
        ],
        [
          { from: "shop/a.py", to: "shop/a.py", names: ["a"] },
          { from: "shop/b.py", to: "foreign:os", names: ["a"] },
        ],
      ),
    ).toEqual({ "shop/a.py": ["a"] });
  });

  it("reports only the names an __all__ lists, never the file's other public functions", () => {
    expect(
      unusedOf([
        {
          id: "shop/application/summary.py",
          exports: ["summarise"],
          hidden: ["detail"],
        },
      ]),
    ).toEqual({ "shop/application/summary.py": ["summarise"] });

    expect(
      unusedOf(
        [
          {
            id: "shop/application/summary.py",
            exports: ["summarise"],
            hidden: ["detail"],
          },
        ],
        [
          {
            from: "shop/b.py",
            to: "shop/application/summary.py",
            names: ["summarise"],
          },
        ],
      ),
    ).toEqual({});
  });

  it.each([
    "shop/tests/helper.py",
    "shop/test_x.py",
    "api/src/x.spec.ts",
    "app/FooTest.kt",
    "src/main/App.kt",
  ])("never reports the skipped file %s", (id) => {
    expect(unusedOf([{ id, exports: ["a"] }], [], ["src/main/**"])).toEqual({});
  });

  it.each(["api/src/index.ts", "shop/src/lib.rs"])(
    "reports the unmarked index-like file %s",
    (id) => {
      expect(unusedOf([{ id, exports: ["a"] }], [], [])).toEqual({
        [id]: ["a"],
      });
    },
  );

  it("matches an entry point glob exactly", () => {
    expect(
      unusedOf(
        [
          { id: "src/main/App.kt", exports: ["a"] },
          { id: "src/mainline/App.kt", exports: ["b"] },
        ],
        [],
        ["src/main/**"],
      ),
    ).toEqual({ "src/mainline/App.kt": ["b"] });
  });

  it("gives a file the file and lines, and a package neither", () => {
    const [module] = new UnusedExportFindings(
      unusedScan([{ id: "shop/a.py", exports: ["a"] }]),
      null,
      BEHAVIOUR,
    ).warnings([]);
    const [pkg] = new UnusedExportFindings(
      unusedScan([{ id: "app/domain", kind: "package", exports: ["Zed"] }]),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(module?.toFinding()).toMatchObject({
      id: "unused_exports:shop/a.py",
      kind: "unused_exports",
      severity: "warning",
      ...principleOf("information-hiding"),
      fixPattern: "narrow-exports",
    });
    expect(module?.members).toEqual([
      {
        file: "shop/a.py",
        name: "a",
        sourceFile: "shop/a.py",
        lines: [10, 10],
      },
    ]);
    expect(pkg?.members).toEqual([{ file: "app/domain", name: "Zed" }]);
  });

  it("sorts findings by id", () => {
    const found = new UnusedExportFindings(
      unusedScan([
        { id: "shop/z.py", exports: ["z"] },
        { id: "shop/a.py", exports: ["a"] },
      ]),
      null,
      BEHAVIOUR,
    ).warnings([]);

    expect(ids(found)).toEqual([
      "unused_exports:shop/a.py",
      "unused_exports:shop/z.py",
    ]);
  });

  it("skips a file the policy lists in entry", () => {
    expect(
      unusedOf(
        [{ id: "app/cli.py", exports: ["a"] }],
        [],
        [],
        "entry:\n  - app/cli.py\n",
      ),
    ).toEqual({});
  });

  it("drops an ignored file and its edges", () => {
    expect(
      unusedOf(
        [
          { id: "vendor/v.py", exports: ["v"] },
          { id: "lib/x.py", exports: ["x"] },
        ],
        [{ from: "vendor/v.py", to: "lib/x.py", names: ["x"] }],
        [],
        "ignore: [vendor/**]\n",
      ),
    ).toEqual({ "lib/x.py": ["x"] });
  });

  it("reports exactly the partly used and the wholly unused files", () => {
    expect(
      unusedOf(
        [
          { id: "m/one.py", exports: ["used", "spare"] },
          { id: "m/two.py", exports: ["caller"] },
          { id: "m/three.py", exports: ["p", "q"] },
        ],
        [{ from: "m/two.py", to: "m/one.py", names: ["used"] }],
      ),
    ).toEqual({
      "m/one.py": ["spare"],
      "m/two.py": ["caller"],
      "m/three.py": ["p", "q"],
    });
  });

  it("is off by default and on when switched", () => {
    const scan = unusedScan([{ id: "shop/a.py", exports: ["a"] }]);
    const off = new StructureSensing(
      scan,
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const on = new StructureSensing(
      scan,
      null,
      {
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          unused_exports: true,
        },
      },
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(ids(off.document.findings)).not.toContain(
      "unused_exports:shop/a.py",
    );
    expect(off.document.settings.warnings).toMatchObject({
      unused_exports: false,
      private_imports: true,
      long_function: true,
    });
    expect(ids(on.document.findings)).toContain("unused_exports:shop/a.py");
  });

  it("resolves absent, true and false", () => {
    const resolve = (yaml: string) =>
      resolveStructureSettings(parseConfig(yaml));
    const switched = (value: string) =>
      (
        resolve(
          `sensors:\n  structure:\n    warnings: { unused_exports: ${value} }\n`,
        ) as StructureSettings
      ).warnings.unused_exports;

    expect(
      (resolveStructureSettings(null) as StructureSettings).warnings
        .unused_exports,
    ).toBe(false);
    expect(switched("true")).toBe(true);
    expect(switched("false")).toBe(false);
    expect(() =>
      parseConfig(
        'sensors:\n  structure:\n    warnings: { unused_exports: "yes" }\n',
      ),
    ).toThrow(InputError);
  });

  it("prints the switch after orphan", () => {
    const base = "cycle on, orphan on";

    expect(
      new SettingsDescription({
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          unused_exports: true,
        },
        entry_points: ["a"],
      }).text(),
    ).toBe(
      `${base}, unused_exports on, private_imports on, long_function on, long_function_limit 20, complexity on, complexity_limit 10, entry_points 1`,
    );
  });

  it("gives the known exports of the committed fixture scans", () => {
    const expected: Record<string, Record<string, string[]>> = {
      python: {
        "shop/adapters/special_store.py": ["SpecialStore"],
        "shop/application/lookup.py": ["lookup"],
        "shop/application/place.py": ["place"],
        "shop/application/refund.py": ["refund"],
      },
      typescript: {
        "api/src/cache.ts": ["cached"],
        "api/src/place.ts": ["place"],
      },
      kotlin: {
        "app/src/main/kotlin/shop/clients/PaymentClient.kt": ["PaymentClient"],
        "app/src/main/kotlin/shop/domain/Currency.kt": [
          "Currency",
          "Currency.Companion",
        ],
        "app/src/main/kotlin/shop/persistence/JdbcOrderStore.kt": [
          "JdbcOrderStore",
        ],
      },
      rust: {},
    };

    for (const [language, names] of Object.entries(expected)) {
      const scan = validateScan(
        JSON.parse(
          readFileSync(
            join(REPO, "fixtures", language, "expected-scan.json"),
            "utf8",
          ),
        ),
      );
      const found = new UnusedExportFindings(scan, null, BEHAVIOUR).warnings(
        [],
      );

      expect(
        Object.fromEntries(
          found.map((finding) => [
            finding.files[0],
            (finding.members ?? []).map((member) => member.name),
          ]),
        ),
      ).toEqual(names);
    }
  });
});

describe("the former unused-exports short form", () => {
  it.each([
    "sensors:\n  unused-exports: {}\n",
    'sensors:\n  unused-exports: { entry_points: ["a"] }\n',
  ])("is rejected naming its path: %j", (yaml) => {
    let thrown: unknown;

    try {
      parseConfig(yaml);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InputError);
    expect((thrown as InputError).messages.join("\n")).toContain(
      "config/sensors/unused-exports",
    );
  });

  it("still accepts the command form", () => {
    const config = parseConfig(
      "sensors:\n  unused-exports:\n    command: [node, run.mjs]\n",
    );

    expect(config.sensors()?.["unused-exports"]).toEqual({
      command: ["node", "run.mjs"],
    });
  });
});

type PrivateModule = {
  id: string;
  language?: string;
  members?: { name: string; exported: boolean; line?: number }[];
};

type PrivateEdge = {
  from: string;
  to: string;
  names?: string[];
  line?: number;
};

function privateScan(modules: PrivateModule[], edges: PrivateEdge[]) {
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
    modules: modules.map((module) => ({
      id: module.id,
      language: module.language ?? "python",
      kind: "module",
      members: (module.members ?? []).map((member) => ({
        line: 1,
        ...member,
        kind: "constant",
      })),
    })),
    edges: edges.map((edge, index) => ({
      from: edge.from,
      to: edge.to,
      kind: "depends",
      line: edge.line ?? index + 1,
      ...(edge.names === undefined ? {} : { names: edge.names }),
    })),
    foreign: [],
  });
}

describe("private_imports", () => {
  const owner = (
    members: { name: string; exported: boolean; line?: number }[],
    language = "python",
  ): PrivateModule => ({ id: "lib/shared.py", language, members });

  const found = (
    modules: PrivateModule[],
    edges: PrivateEdge[],
    policy: string | null = null,
  ) =>
    new PrivateImportFindings(
      privateScan(modules, edges),
      policy === null ? null : parsePolicy(policy),
      BEHAVIOUR,
    ).warnings();

  const importer = (id = "app/store.py"): PrivateModule => ({
    id,
    language: "python",
  });

  it("reports an underscore name on the importing file", () => {
    const result = found(
      [owner([{ name: "_COLUMNS", exported: false, line: 4 }]), importer()],
      [{ from: "app/store.py", to: "lib/shared.py", names: ["_COLUMNS"] }],
    );

    expect(ids(result)).toEqual(["private_imports:app/store.py"]);
    expect(result[0]?.toFinding()).toMatchObject({
      kind: "private_imports",
      severity: "warning",
      ...principleOf("information-hiding"),
    });
    expect(result[0]?.fixPattern).toBeUndefined();
    expect(result[0]?.summary).not.toContain("Parnas");
    expect(result[0]?.members).toEqual([
      {
        file: "lib/shared.py",
        name: "_COLUMNS",
        sourceFile: "lib/shared.py",
        lines: [4, 4],
      },
    ]);
  });

  it("reports nothing for a dunder name the scanner never records", () => {
    const modules = [owner([{ name: "helper", exported: true }]), importer()];
    const edges = [
      { from: "app/store.py", to: "lib/shared.py", names: ["__version__"] },
    ];

    expect(modules[0]?.members?.length).toBeGreaterThan(0);
    expect(edges[0]?.names).toContain("__version__");
    expect(found(modules, edges)).toEqual([]);
  });

  it("reports a name left out of __all__", () => {
    const result = found(
      [owner([{ name: "helper", exported: false }]), importer()],
      [{ from: "app/store.py", to: "lib/shared.py", names: ["helper"] }],
    );

    expect(result[0]?.members?.map((member) => member.name)).toEqual([
      "helper",
    ]);
  });

  it("reports nothing for a name in __all__", () => {
    expect(
      found(
        [owner([{ name: "Order", exported: true }]), importer()],
        [{ from: "app/store.py", to: "lib/shared.py", names: ["Order"] }],
      ),
    ).toEqual([]);
  });

  it("skips a test file importer and keeps a source importer", () => {
    const edge = (from: string) => ({
      from,
      to: "lib/shared.py",
      names: ["_COLUMNS"],
    });

    expect(
      ids(
        found(
          [
            owner([{ name: "_COLUMNS", exported: false }]),
            importer("tests/test_store.py"),
            importer("src/store.py"),
          ],
          [edge("tests/test_store.py"), edge("src/store.py")],
        ),
      ),
    ).toEqual(["private_imports:src/store.py"]);
  });

  it.each(["typescript", "rust"])("reports nothing in %s", (language) => {
    expect(
      found(
        [
          owner([{ name: "_COLUMNS", exported: false }], language),
          { id: "app/store.py", language },
        ],
        [{ from: "app/store.py", to: "lib/shared.py", names: ["_COLUMNS"] }],
      ),
    ).toEqual([]);
  });

  it("names only the private recorded names of a mixed import", () => {
    const result = found(
      [
        owner([
          { name: "_a", exported: false },
          { name: "Pub", exported: true },
        ]),
        importer(),
        importer("app/other.py"),
      ],
      [
        {
          from: "app/store.py",
          to: "lib/shared.py",
          names: ["_a", "Pub", "_ghost"],
        },
        { from: "app/other.py", to: "lib/shared.py", names: ["Pub"] },
      ],
    );

    expect(ids(result)).toEqual(["private_imports:app/store.py"]);
    expect(result[0]?.members?.map((member) => member.name)).toEqual(["_a"]);
  });

  it("merges several imports across two owners", () => {
    const result = found(
      [
        { id: "lib/a.py", members: [{ name: "_x", exported: false }] },
        {
          id: "lib/b.py",
          members: [
            { name: "_z", exported: false },
            { name: "_y", exported: false },
          ],
        },
        importer(),
      ],
      [
        { from: "app/store.py", to: "lib/a.py", names: ["_x"], line: 9 },
        { from: "app/store.py", to: "lib/a.py", names: ["_x"], line: 3 },
        {
          from: "app/store.py",
          to: "lib/b.py",
          names: ["_z", "_y"],
          line: 5,
        },
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.dependencies).toEqual([
      { from: "app/store.py", to: "lib/a.py", kind: "depends", lines: [3, 9] },
      { from: "app/store.py", to: "lib/b.py", kind: "depends", lines: [5] },
    ]);
    expect(result[0]?.members?.map((m) => `${m.file}:${m.name}`)).toEqual([
      "lib/a.py:_x",
      "lib/b.py:_y",
      "lib/b.py:_z",
    ]);
    expect(result[0]?.summary).toContain("from 2 files");
  });

  it("leaves unknown data unreported", () => {
    expect(
      found(
        [owner([]), importer()],
        [{ from: "app/store.py", to: "lib/shared.py", names: ["_a"] }],
      ),
    ).toEqual([]);
    expect(
      found(
        [owner([{ name: "_a", exported: false }]), importer()],
        [{ from: "app/store.py", to: "lib/shared.py" }],
      ),
    ).toEqual([]);
  });

  it("honours a policy ignore of the owner", () => {
    const modules = [owner([{ name: "_a", exported: false }]), importer()];
    const edges = [
      { from: "app/store.py", to: "lib/shared.py", names: ["_a"] },
    ];
    const policy = (glob: string) => `ignore: [${glob}]\n`;

    expect(found(modules, edges, policy("lib/**"))).toEqual([]);
    expect(ids(found(modules, edges, policy("other/**")))).toEqual([
      "private_imports:app/store.py",
    ]);
  });

  it("skips a self edge and a foreign target", () => {
    expect(
      found(
        [owner([{ name: "_a", exported: false }])],
        [
          { from: "lib/shared.py", to: "lib/shared.py", names: ["_a"] },
          { from: "lib/shared.py", to: "foreign:os", names: ["_a"] },
        ],
      ),
    ).toEqual([]);
  });

  it("is switched by the sensor and recorded", () => {
    const scan = privateScan(
      [owner([{ name: "_a", exported: false }]), importer()],
      [{ from: "app/store.py", to: "lib/shared.py", names: ["_a"] }],
    );
    const on = new StructureSensing(
      scan,
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const off = new StructureSensing(
      scan,
      null,
      {
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          private_imports: false,
          long_function: false,
        },
      },
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(ids(on.document.findings)).toContain("private_imports:app/store.py");
    expect(ids(off.document.findings)).not.toContain(
      "private_imports:app/store.py",
    );
    expect(off.document.settings.warnings).toMatchObject({
      private_imports: false,
      long_function: false,
    });
  });

  it("resolves absent, true and false and describes them", () => {
    const resolve = (yaml: string) =>
      (resolveStructureSettings(parseConfig(yaml)) as StructureSettings)
        .warnings.private_imports;
    const warn = (value: string) =>
      `sensors:\n  structure:\n    warnings:\n      private_imports: ${value}\n`;

    expect(resolve("sensors:\n  structure: {}\n")).toBe(true);
    expect(resolve(warn("true"))).toBe(true);
    expect(resolve(warn("false"))).toBe(false);
    expect(
      new SettingsDescription(DEFAULT_STRUCTURE_SETTINGS).text(),
    ).toContain("unused_exports off, private_imports on");
    expect(
      new SettingsDescription({
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          private_imports: false,
          long_function: false,
        },
      }).text(),
    ).toContain("unused_exports off, private_imports off");
  });

  it("parses a boolean and rejects any other type", () => {
    const read = (path: string) =>
      readFileSync(join(REPO, "schema/config-examples", path), "utf8");

    expect(() =>
      parseConfig(
        "sensors:\n  structure:\n    warnings:\n      private_imports: false\n",
      ),
    ).not.toThrow();
    expect(() =>
      parseConfig(
        'sensors:\n  structure:\n    warnings:\n      private_imports: "yes"\n',
      ),
    ).toThrow(InputError);
    expect(() =>
      parseConfig(read("invalid/sensors-private-imports-not-boolean.yaml")),
    ).toThrow(InputError);
  });

  it("measures the committed fixture scans", () => {
    const run = (path: string) =>
      new PrivateImportFindings(
        validateScan(
          JSON.parse(readFileSync(join(REPO, "fixtures", path), "utf8")),
        ),
        null,
        BEHAVIOUR,
      ).warnings();
    const python = run("python/expected-scan.json");

    expect(ids(python)).toEqual([
      "private_imports:shop/application/place.py",
      "private_imports:shop/domain/__init__.py",
    ]);
    expect(
      python.map((finding) => [
        finding.members?.map((m) => `${m.file}:${m.name}`),
        finding.dependencies?.map((edge) => edge.lines),
      ]),
    ).toEqual([
      [["shop/domain/order.py:new_order"], [[1]]],
      [["shop/domain/order.py:new_order"], [[2]]],
    ]);

    for (const path of [
      "python/script-folder/expected-scan.json",
      "python/src-layout/expected-scan.json",
      "abstractness/python/expected-scan.json",
      "abstractness/kotlin/expected-scan.json",
      "abstractness/rust/expected-scan.json",
      "abstractness/typescript/expected-scan.json",
      "kotlin/expected-scan.json",
      "rust/expected-scan.json",
      "csharp/expected-scan.json",
    ]) {
      expect(run(path), path).toEqual([]);
    }
  });
});

describe("long_function", () => {
  type Fn = {
    name: string;
    line?: number;
    end_line?: number;
    body_line?: number;
  };

  type Mod = {
    id: string;
    language?: string;
    functions?: Fn[];
    classes?: { name: string; methods: Fn[] }[];
  };

  const scanWith = (modules: Mod[]) =>
    validateScan({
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
      modules: modules.map((module) => ({
        id: module.id,
        language: module.language ?? "python",
        kind: "module",
        members: [
          ...(module.functions ?? []).map((fn) => ({
            params: [],
            ...fn,
            exported: true,
            kind: "function",
          })),
          ...(module.classes ?? []).map((cls) => ({
            name: cls.name,
            exported: true,
            kind: "class",
            line: 1,
            methods: cls.methods.map((method) => ({
              params: [],
              private: false,
              ...method,
            })),
          })),
        ],
      })),
      edges: [],
      foreign: [],
    });

  const found = (modules: Mod[], policy: string | null = null) =>
    new LongFunctionFindings(
      scanWith(modules),
      policy === null ? null : parsePolicy(policy),
      BEHAVIOUR,
    ).warnings();

  const foundAt = (modules: Mod[], limit: number) =>
    new LongFunctionFindings(scanWith(modules), null, BEHAVIOUR).warnings(
      limit,
    );

  const span = (name: string, line: number, end_line: number): Fn => ({
    name,
    line,
    end_line,
  });

  it("reports a 25-line function at limit 20, not at limit 25, and a 26-line one at 25", () => {
    const at25 = [{ id: "lib/a.py", functions: [span("f", 1, 25)] }];
    const at26 = [{ id: "lib/a.py", functions: [span("g", 1, 26)] }];

    expect(ids(foundAt(at25, 20))).toEqual(["long_function:lib/a.py::f"]);
    expect(foundAt(at25, 25)).toEqual([]);
    expect(ids(foundAt(at26, 25))).toEqual(["long_function:lib/a.py::g"]);
    expect(
      foundAt([{ id: "lib/a.py", functions: [span("h", 1, 30)] }], 30),
    ).toEqual([]);
  });

  it("states the limit in force and keeps the published figure in the measures when the limit is tuned", () => {
    const [finding] = foundAt(
      [{ id: "lib/a.py", functions: [span("f", 1, 34)] }],
      30,
    );

    expect(finding?.summary).toBe("f is 34 lines, over the limit of 30");
    expect(finding?.measures).toEqual({
      lines: 34,
      limit: 30,
      published: 20,
    });
    expect(finding?.toFinding()).toMatchObject(principleOf("small-functions"));
  });

  it("carries no published measure at the published limit", () => {
    const [finding] = foundAt(
      [{ id: "lib/a.py", functions: [span("f", 1, 34)] }],
      20,
    );

    expect(finding?.measures).toEqual({ lines: 34, limit: 20 });
  });

  it("gives none at 20 lines and one at 21", () => {
    const result = found([
      {
        id: "lib/store.py",
        functions: [span("a", 1, 20), span("b", 30, 50)],
      },
    ]);

    expect(ids(result)).toEqual(["long_function:lib/store.py::b"]);
    expect(result[0]?.toFinding()).toMatchObject({
      kind: "long_function",
      severity: "warning",
      ...principleOf("small-functions"),
    });
    expect(result[0]?.fixPattern).toBeUndefined();
    expect(result[0]?.summary).toBe("b is 21 lines, over the limit of 20");
    expect(result[0]?.summary).not.toContain("Martin");
    expect(result[0]?.files).toEqual(["lib/store.py"]);
  });

  describe("measuring the body", () => {
    const withBody = (
      name: string,
      line: number,
      body_line: number,
      end_line: number,
    ): Fn => ({ name, line, end_line, body_line });

    it("does not report a 31-line signature with a one-line body, while the same span without body_line is reported", () => {
      const annotated = [
        { id: "lib/a.py", functions: [withBody("f", 1, 32, 32)] },
      ];
      const unmeasured = [{ id: "lib/a.py", functions: [span("f", 1, 32)] }];

      expect(foundAt(annotated, 30)).toEqual([]);
      expect(foundAt(unmeasured, 30)[0]?.summary).toBe(
        "f is 32 lines, over the limit of 30",
      );
    });

    it("reports a 25-line body at limit 20 with its body length", () => {
      const result = foundAt(
        [{ id: "lib/a.py", functions: [withBody("f", 1, 10, 34)] }],
        20,
      );

      expect(result[0]?.summary).toBe(
        "f has a 25-line body, over the limit of 20",
      );
      expect(result[0]?.measures).toEqual({
        lines: 25,
        limit: 20,
        body_line: 10,
      });
      expect(result[0]?.members?.[0]?.lines).toEqual([1, 34]);
    });

    it("gives none at a 20-line body and one at a 21-line body", () => {
      const at = (end: number) => [
        { id: "lib/a.py", functions: [withBody("f", 1, 5, end)] },
      ];

      expect(foundAt(at(24), 20)).toEqual([]);
      expect(ids(foundAt(at(25), 20))).toEqual(["long_function:lib/a.py::f"]);
    });

    it("gives nothing when the body starts after the end line", () => {
      expect(
        foundAt(
          [{ id: "lib/a.py", functions: [withBody("f", 1, 50, 40)] }],
          20,
        ),
      ).toEqual([]);
    });

    it("measures a method by its body", () => {
      const annotated = [
        {
          id: "lib/a.py",
          classes: [{ name: "C", methods: [withBody("m", 2, 40, 41)] }],
        },
      ];
      const long = [
        {
          id: "lib/a.py",
          classes: [{ name: "C", methods: [withBody("m", 2, 5, 40)] }],
        },
      ];

      expect(foundAt(annotated, 30)).toEqual([]);
      expect(foundAt(long, 30)[0]?.summary).toBe(
        "C.m has a 36-line body, over the limit of 30",
      );
    });

    it("measures each function the way its own record allows", () => {
      const result = foundAt(
        [
          {
            id: "lib/a.py",
            functions: [withBody("a", 1, 2, 30), span("b", 40, 70)],
          },
        ],
        20,
      );

      expect(result.map((record) => record.summary)).toEqual([
        "a has a 29-line body, over the limit of 20",
        "b is 31 lines, over the limit of 20",
      ]);
    });
  });

  it("counts a method like a function", () => {
    const result = found([
      {
        id: "lib/store.py",
        classes: [{ name: "Store", methods: [span("save", 10, 40)] }],
      },
    ]);

    expect(ids(result)).toEqual(["long_function:lib/store.py::Store.save"]);
    expect(result[0]?.members).toEqual([
      {
        file: "lib/store.py",
        name: "Store.save",
        sourceFile: "lib/store.py",
        lines: [10, 40],
      },
    ]);
    expect(result[0]?.measures).toEqual({ lines: 31, limit: 20 });
    expect(result[0]?.summary).toContain("Store.save is 31 lines");
  });

  it("gives none for a function or method with no range", () => {
    const result = found([
      {
        id: "lib/store.py",
        functions: [{ name: "open", line: 1 }, span("long_one", 5, 60)],
        classes: [{ name: "Store", methods: [{ name: "save", line: 70 }] }],
      },
    ]);

    expect(ids(result)).toEqual(["long_function:lib/store.py::long_one"]);
  });

  it("gives none for a test file", () => {
    const result = found([
      { id: "tests/test_store.py", functions: [span("a", 1, 40)] },
      { id: "src/store.test.ts", functions: [span("a", 1, 40)] },
      { id: "src/store.py", functions: [span("a", 1, 40)] },
    ]);

    expect(ids(result)).toEqual(["long_function:src/store.py::a"]);
  });

  it("appends the line to a duplicated name", () => {
    const twice = found([
      {
        id: "lib/store.py",
        functions: [span("load", 1, 30), span("load", 40, 80)],
      },
    ]);
    const once = found([
      { id: "lib/store.py", functions: [span("load", 1, 30)] },
    ]);
    const mixed = found([
      {
        id: "lib/store.py",
        functions: [span("load", 1, 5), span("load", 40, 80)],
      },
    ]);

    expect(ids(twice)).toEqual([
      "long_function:lib/store.py::load@1",
      "long_function:lib/store.py::load@40",
    ]);
    expect(ids(once)).toEqual(["long_function:lib/store.py::load"]);
    expect(ids(mixed)).toEqual(["long_function:lib/store.py::load@40"]);
  });

  it("skips a file a policy ignore removes", () => {
    const modules = [{ id: "lib/store.py", functions: [span("a", 1, 40)] }];
    const ignoring = "ignore: [lib/**]\n";
    const other = "ignore: [other/**]\n";

    expect(ids(found(modules, ignoring))).toEqual([]);
    expect(ids(found(modules, other))).toEqual([
      "long_function:lib/store.py::a",
    ]);
  });

  it.each(["python", "typescript", "kotlin", "rust", "csharp"])(
    "measures a %s file",
    (language) => {
      const result = found([
        {
          id: `src/store.${language}`,
          language,
          functions: [span("a", 1, 21)],
        },
      ]);

      expect(result).toHaveLength(1);
    },
  );

  it("is switched by the sensor, resolved and recorded", () => {
    const scan = scanWith([
      { id: "lib/store.py", functions: [span("a", 1, 40)] },
    ]);
    const on = new StructureSensing(
      scan,
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const off = new StructureSensing(
      scan,
      null,
      {
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          long_function: false,
        },
      },
      BEHAVIOUR,
    ).sense(CONTEXT);
    const resolve = (yaml: string) =>
      (resolveStructureSettings(parseConfig(yaml)) as StructureSettings)
        .warnings.long_function;
    const warn = (value: string) =>
      `sensors:\n  structure:\n    warnings:\n      long_function: ${value}\n`;

    expect(ids(on.document.findings)).toContain(
      "long_function:lib/store.py::a",
    );
    expect(
      ids(off.document.findings).some((id) => id.startsWith("long_function:")),
    ).toBe(false);
    expect(
      (off.document.settings.warnings as StructureSettings["warnings"])
        .long_function,
    ).toBe(false);
    expect(resolve("sensors:\n  structure: {}\n")).toBe(true);
    expect(resolve(warn("true"))).toBe(true);
    expect(resolve(warn("false"))).toBe(false);
    expect(
      new SettingsDescription(DEFAULT_STRUCTURE_SETTINGS).text(),
    ).toContain("private_imports on, long_function on");
    expect(
      new SettingsDescription({
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: {
          ...DEFAULT_STRUCTURE_SETTINGS.warnings,
          long_function: false,
        },
      }).text(),
    ).toContain("private_imports on, long_function off");
  });

  it("parses a boolean and rejects any other type", () => {
    const read = (path: string) =>
      readFileSync(join(REPO, "schema/config-examples", path), "utf8");

    expect(() =>
      parseConfig(
        "sensors:\n  structure:\n    warnings:\n      long_function: false\n",
      ),
    ).not.toThrow();
    expect(() =>
      parseConfig(
        'sensors:\n  structure:\n    warnings:\n      long_function: "yes"\n',
      ),
    ).toThrow(InputError);
    expect(() =>
      parseConfig(read("invalid/sensors-long-function-not-boolean.yaml")),
    ).toThrow(InputError);
  });

  it("finds nothing over the committed fixture scans", () => {
    const paths = execFileSync(
      "git",
      ["ls-files", "fixtures", "--", "*expected-scan.json"],
      { cwd: REPO, encoding: "utf8" },
    )
      .split("\n")
      .filter((path) => path.endsWith("expected-scan.json"));

    expect(paths.length).toBeGreaterThanOrEqual(11);

    let withFunctions = 0;

    for (const path of paths) {
      const scan = validateScan(
        JSON.parse(readFileSync(join(REPO, path), "utf8")),
      );
      const lengths = scan.files.flatMap((file) =>
        file.members.flatMap((member) =>
          member.kind === "function"
            ? [functionLength(member.line, member.endLine)]
            : (member.methods ?? []).map((method) =>
                functionLength(method.line, method.endLine),
              ),
        ),
      );
      const measured = lengths.filter(
        (length): length is number => length !== null,
      );

      withFunctions += measured.length > 0 ? 1 : 0;
      expect(Math.max(0, ...measured), path).toBeLessThan(21);
      expect(
        new LongFunctionFindings(scan, null, BEHAVIOUR).warnings(),
        path,
      ).toEqual([]);
    }

    expect(withFunctions).toBeGreaterThanOrEqual(paths.length - 1);
  });
});
