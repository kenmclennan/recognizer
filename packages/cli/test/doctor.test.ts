import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ProblemCode,
  ProblemTitle,
  SuiteSettings,
} from "@recognizer/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { run } from "../src/cli.js";
import { loadKeys } from "../src/config-keys.js";
import { RETIRED_KEYS } from "../src/config-retired.js";
import { setValue, unsetValue } from "../src/key-text.js";
import { REPO } from "./helpers.js";
import { registeredPlugins } from "./registered-plugins.js";
import { fakeIo, PYTHON, ROOT, scanJson } from "./scan-helpers.js";
import {
  STRUCTURE_PROGRAM,
  structureInstalled,
} from "./support/structure-installed.js";

beforeEach(() => {
  vi.spyOn(process, "cwd").mockReturnValue(ROOT);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const COMMIT = "abc123";
const CACHE = `${ROOT}/.recognizer/cache/scan.python.json`;
const READY_SENSOR =
  "sensors:\n  crap:\n    command: [recognizer-sense-crap, run]\n";
const POLICY = 'entry:\n  - "m*.py"\n';

interface Setup {
  config?: string | null;
  policy?: string | null;
  cache?: string | null;
  status?: string;
  scanner?: boolean;
  onPath?: string[];
  env?: Record<string, string>;
  files?: Record<string, string>;
  gap?: boolean;
  manifestsAnswer?: boolean;
}

function setup(options: Setup = {}) {
  const files: Record<string, string> = {
    [`${ROOT}/m0.py`]: "",
    ...(options.config === null || options.config === undefined
      ? {}
      : { [`${ROOT}/.recognizer/config.yaml`]: options.config }),
    ...(options.policy === null || options.policy === undefined
      ? {}
      : { [`${ROOT}/.recognizer/policy.yaml`]: options.policy }),
    ...(options.cache === null || options.cache === undefined
      ? {}
      : { [CACHE]: options.cache }),
    ...options.files,
  };
  const installed =
    options.onPath ??
    [
      options.config?.includes("recognizer-sense-crap")
        ? ["recognizer-sense-crap"]
        : [],
      options.config?.includes("\n  structure:") ? [STRUCTURE_PROGRAM] : [],
    ].flat();
  const structure = installed.includes(STRUCTURE_PROGRAM);
  const pathSubject = options.env?.PATH !== undefined;
  const registered =
    installed.length === 0 || pathSubject
      ? undefined
      : registeredPlugins(
          installed.map((program) => ({
            kind: "sensor" as const,
            name: program.replace("recognizer-sense-", ""),
          })),
        );

  return fakeIo({
    commit: COMMIT,
    status: options.status,
    files: { ...registered?.files, ...files },
    env: { ...registered?.env, ...options.env },
    scanners: options.scanner === false ? {} : { [PYTHON]: {} },
    onPath: registered === undefined ? installed : [],
    programs: structure ? structureInstalled().programs : undefined,
    sensorManifests: options.manifestsAnswer !== false,
    sensorsPreflight: options.gap
      ? {
          run: () => ({
            stdout: `${JSON.stringify({ gaps: [{ code: "no-coverage", suite: null, line: "crap has no coverage" }] })}\n`,
          }),
        }
      : undefined,
  });
}

function doctor(fake: ReturnType<typeof setup>, ...args: string[]) {
  const status = run(["doctor", ...args], fake.io);

  return { status, out: fake.out(), err: fake.err() };
}

function json(fake: ReturnType<typeof setup>, ...args: string[]) {
  const result = doctor(fake, ...args, "--json");

  return { ...result, report: JSON.parse(result.out) };
}

const current = scanJson(2, 1, { commit: COMMIT }, "  ");
const clean = {
  config: READY_SENSOR,
  policy: POLICY,
  cache: current,
};

function configCodes(report: Parameters<typeof codes>[0]): string[] {
  return codes(report).filter((code) => code.startsWith("config:"));
}

function codes(report: {
  areas: { name: string; problems: { code: string }[] }[];
}) {
  return report.areas.flatMap((area) =>
    area.problems.map((problem) => `${area.name}:${problem.code}`),
  );
}

describe("doctor: a clean repository", () => {
  it("prints No problems last and exits 0", () => {
    const result = doctor(setup(clean), ROOT);

    expect(result.status).toBe(0);
    expect(result.out.trimEnd().split("\n").pop()).toBe("No problems");
  });

  it("gives the whole clean --json document", () => {
    const result = json(setup(clean), ROOT);

    expect(result.status).toBe(0);
    expect(result.report).toEqual({
      repository: ROOT,
      ok: true,
      problems: 0,
      warnings: 0,
      areas: [
        { name: "config", skipped: null, problems: [] },
        { name: "policy", skipped: null, problems: [] },
        { name: "scanners", skipped: null, problems: [] },
        { name: "sensors", skipped: null, problems: [] },
        { name: "describers", skipped: null, problems: [] },
      ],
    });
    expect(result.out).toBe(`${JSON.stringify(result.report, null, 2)}\n`);
  });

  it("checks a repository with no config, no policy and no sensors", () => {
    const result = doctor(setup(), ROOT);

    expect(result.status).toBe(0);
    expect(result.out).toBe("No problems\n");
  });
});

describe("doctor: config", () => {
  const RETIRED = "sensors:\n  structure:\n    distance_threshold: 0.5\n";

  it("reports a retired key with its --unset fix, as one problem", () => {
    const result = json(setup({ config: RETIRED }));

    expect(result.status).toBe(1);
    expect(result.report).toEqual({
      repository: ROOT,
      ok: false,
      problems: 1,
      warnings: 0,
      areas: [
        {
          name: "config",
          skipped: null,
          problems: [
            {
              severity: "problem",
              code: "config-retired",
              subject: "sensors.structure.distance_threshold",
              title: expect.any(String),
              line: expect.stringContaining(
                "config/sensors/structure/distance_threshold is retired",
              ),
              fix: {
                text: "recognizer config --unset sensors.structure.distance_threshold",
                command:
                  "recognizer config --unset sensors.structure.distance_threshold",
              },
            },
          ],
        },
        { name: "policy", skipped: null, problems: [] },
        { name: "scanners", skipped: null, problems: [] },
        { name: "sensors", skipped: null, problems: [] },
        { name: "describers", skipped: null, problems: [] },
      ],
    });
  });

  it("prints the problem count and the fix under the line", () => {
    const result = doctor(setup({ config: RETIRED }));

    expect(result.status).toBe(1);
    expect(result.out).toMatch(
      /^config\n {2}config\/sensors\/structure\/distance_threshold is retired[^\n]*\n {4}fix: recognizer config --unset sensors\.structure\.distance_threshold\n1 problem\n$/,
    );
  });

  it("reports every retired key", () => {
    const text = [
      "overlays: {}",
      "describer:",
      "  command: [x]",
      '  version: "1"',
      "install:",
      "  recognizer-sense-crap: x",
      "sensors:",
      "  crap:",
      "    manifest: [x]",
      "  structure:",
      "    distance_threshold: 1",
      "    hub_threshold: 1",
      "    instability_gap: 1",
      "    composition_roots: []",
      "    warnings:",
      "      stable_abstractions: true",
      "      hub: true",
      "      stable_dependencies: true",
      "      folder_cycle: true",
      "      policy_drift: true",
      "  thresholds:",
      "    complexity: off",
      "",
    ].join("\n");
    const result = json(setup({ config: text }));
    const found = result.report.areas[0].problems;
    const expected = [
      ...RETIRED_KEYS.map((retired) =>
        retired.path.join(".").replace("*", "crap"),
      ),
      ...[
        "distance_threshold",
        "hub_threshold",
        "instability_gap",
        "composition_roots",
        "warnings.stable_abstractions",
        "warnings.hub",
        "warnings.stable_dependencies",
        "warnings.folder_cycle",
        "warnings.policy_drift",
      ].map((key) => `sensors.structure.${key}`),
    ];

    expect(found.map((problem: { code: string }) => problem.code)).toEqual(
      Array(expected.length).fill("config-retired"),
    );
    expect(
      found.map((problem: { subject: string }) => problem.subject).sort(),
    ).toEqual([...expected].sort());
  });

  it("reports an empty sensor section with --remove-section", () => {
    const result = json(setup({ config: "sensors:\n  crap:\n" }));

    expect(result.report.areas[0].problems).toEqual([
      {
        severity: "problem",
        code: "config-empty",
        subject: "sensors.crap",
        title: expect.any(String),
        line: "config sensors.crap is empty: delete the section or give it settings",
        fix: {
          text: "recognizer config --remove-section sensors.crap",
          command: "recognizer config --remove-section sensors.crap",
        },
      },
    ]);
  });

  it("gives a text fix for an empty section that is not a sensor", () => {
    const result = json(setup({ config: "tests:\n" }));
    const [problem] = result.report.areas[0].problems;

    expect(problem.code).toBe("config-empty");
    expect(problem.fix.command).toBeNull();
  });

  it("title names the subject: config-duplicate-suite", () => {
    const suite = (name: string) =>
      `  - name: ${name}\n    language: python\n    directory: .\n    command: pytest\n    coverage:\n      path: c.lcov\n      format: lcov\n`;
    const titleFor = (name: string) =>
      json(setup({ config: `tests:\n${suite(name)}${suite(name)}` })).report
        .areas[0].problems[0].title;

    expect(titleFor("web")).toBe("Two test suites are named web");
    expect(titleFor("api")).toBe("Two test suites are named api");
  });

  it("fixed titles ignore the subject", () => {
    const retired = (key: string) =>
      json(
        setup({
          config: `sensors:\n  ${key}:\n    coverage:\n      below: 0.7\n`,
        }),
      ).report.areas[0].problems[0];

    expect(retired("thresholds").title).toBe("Settings moved to new places");
    expect(new ProblemTitle("scan-missing").text("python")).toBe(
      new ProblemTitle("scan-missing").text("kotlin,rust"),
    );
    expect(new ProblemTitle("policy-entry").text("a/**")).toBe(
      new ProblemTitle("policy-entry").text("b/**"),
    );
    expect(new ProblemTitle("config-invalid").text("a.b")).toBe(
      new ProblemTitle("config-invalid").text("c.d"),
    );
  });

  it("reports a duplicate suite name", () => {
    const suite = (name: string) =>
      `  - name: ${name}\n    language: python\n    directory: .\n    command: pytest\n    coverage:\n      path: c.lcov\n      format: lcov\n`;
    const result = json(
      setup({
        config: `tests:\n${suite("unit")}${suite("unit")}`,
      }),
    );

    expect(codes(result.report)).toEqual(["config:config-duplicate-suite"]);
    expect(result.report.areas[0].problems[0].subject).toBe("unit");
    expect(result.report.areas[0].problems[0].fix.command).toBeNull();
  });

  it("reports a schema fault as config-invalid", () => {
    const result = json(
      setup({
        config: "sensors:\n  crap:\n    threshold: -1\n",
      }),
    );

    expect(codes(result.report)).toContain("config:config-invalid");
    expect(result.report.areas[0].problems[0].fix.command).toBeNull();
    expect(result.report.areas[3].skipped).toBe("config has problems");
  });

  it("reports unparseable YAML and skips the sensors", () => {
    const result = json(setup({ config: "a: [\n" }));

    expect(codes(result.report)).toEqual(["config:config-yaml"]);
    expect(result.report.areas[3].skipped).toBe("config has problems");

    const text = doctor(setup({ config: "a: [\n" }));

    expect(text.out).toContain("sensors not checked: config has problems");
    expect(text.out.endsWith("1 problem\n")).toBe(true);
  });

  it("reports faults of different codes together", () => {
    const result = json(
      setup({
        config:
          "sensors:\n  crap:\n  structure:\n    hub_threshold: 2\n    warnings:\n      cycle: maybe\n",
      }),
    );

    expect([...new Set(codes(result.report))]).toEqual([
      "config:config-empty",
      "config:config-retired",
      "sensors:plugin-settings",
    ]);
  });

  it("json problems carry a title and text keeps the line", () => {
    const config = "sensors:\n  thresholds:\n    coverage:\n      below: 0.7\n";
    const result = json(setup({ config }));
    const problem = result.report.areas[0].problems[0];
    const text = doctor(setup({ config }), ROOT);

    expect(problem.title).toBe(
      new ProblemTitle("config-retired").text(problem.subject),
    );
    expect(problem.line).toContain("sensors/thresholds");
    expect(text.out).toContain(problem.line);
    expect(text.out).not.toContain(problem.title);
  });

  it("every json problem over a faulty repository has a title from the table", () => {
    const result = json(
      setup({
        config:
          "sensors:\n  crap:\n  thresholds:\n    coverage: off\n  structure:\n    warnings:\n      cycle: maybe\n",
        policy: "components: []\n",
        cache: null,
      }),
    );
    const problems = result.report.areas.flatMap(
      (area: {
        problems: { code: string; subject: string; title: string }[];
      }) => area.problems,
    );

    expect(problems.length).toBeGreaterThan(2);

    for (const problem of problems) {
      expect(problem.title).toBe(
        new ProblemTitle(problem.code as ProblemCode).text(problem.subject),
      );
    }
  });

  const migrationOf = (
    config: string,
    options: { onPath?: string[]; manifestsAnswer?: boolean } = {},
  ) => {
    const result = json(
      setup({
        config,
        onPath: ["recognizer-sense-crap", STRUCTURE_PROGRAM],
        ...options,
      }),
    );
    const problems = result.report.areas[0].problems;

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      code: "config-retired",
      subject: "sensors.thresholds",
    });

    return problems[0] as { line: string; fix: { command: string } };
  };

  it.each([
    [
      "coverage below another figure",
      "sensors:\n  thresholds:\n    coverage:\n      below: 0.7\n",
      "recognizer config sensors.crap.coverage_limit 0.7 && recognizer config --unset sensors.thresholds",
    ],
    [
      "coverage below the default",
      "sensors:\n  thresholds:\n    coverage:\n      below: 0.6\n",
      "recognizer config --unset sensors.thresholds",
    ],
    [
      "coverage off",
      "sensors:\n  thresholds:\n    coverage: off\n",
      "recognizer config sensors.crap.coverage_limit false && recognizer config --unset sensors.thresholds",
    ],
    [
      "a complexity line",
      "sensors:\n  thresholds:\n    complexity:\n      above: 12\n",
      "recognizer config sensors.structure.warnings.complexity.limit 12 && recognizer config --unset sensors.thresholds",
    ],
    [
      "complexity off",
      "sensors:\n  thresholds:\n    complexity: off\n",
      "recognizer config sensors.structure.warnings.complexity false && recognizer config --unset sensors.thresholds",
    ],
    [
      "a coverage and a complexity line",
      "sensors:\n  thresholds:\n    complexity:\n      above: 15\n    coverage:\n      below: 0.5\n",
      "recognizer config sensors.structure.warnings.complexity.limit 15 && recognizer config sensors.crap.coverage_limit 0.5 && recognizer config --unset sensors.thresholds",
    ],
  ])(
    "reports a sensors.thresholds section with one migration fix for %s",
    (_name, config, command) => {
      expect(migrationOf(config).fix.command).toBe(command);
    },
  );

  it("reports a sensors.thresholds section with one migration fix that names what it drops", () => {
    const problem = migrationOf(
      "sensors:\n  thresholds:\n    coverage:\n      below: 0.7\n      severity: violation\n      above: 2\n    churn:\n      above: 20\n",
    );

    expect(problem.line).toContain(
      'coverage.severity "violation" is dropped: no setting replaces it',
    );
    expect(problem.line).toContain(
      "coverage.above 2 is dropped: no setting replaces it",
    );
    expect(problem.line).toContain("churn has no replacement and is dropped");
    expect(problem.fix.command).toBe(
      "recognizer config sensors.crap.coverage_limit 0.7 && recognizer config --unset sensors.thresholds",
    );
  });

  it("reports a coverage below value the limit refuses with the reason the key gives", () => {
    const problem = migrationOf(
      "sensors:\n  thresholds:\n    coverage:\n      below: 5\n",
    );

    expect(problem.line).toContain(
      "coverage.below 5 is dropped: 5 is above the maximum 1",
    );
    expect(problem.fix.command).toBe(
      "recognizer config --unset sensors.thresholds",
    );
  });

  it("drops a coverage threshold when no installed sensor publishes it", () => {
    const problem = migrationOf(
      "sensors:\n  thresholds:\n    coverage:\n      below: 0.7\n",
      { onPath: [], manifestsAnswer: false },
    );

    expect(problem.line).toContain(
      "coverage has no replacement and is dropped",
    );
    expect(problem.fix.command).toBe(
      "recognizer config --unset sensors.thresholds",
    );
  });

  it("leaves a value already set at the new key alone", () => {
    const problem = migrationOf(
      "sensors:\n  crap:\n    coverage_limit: 0.8\n  thresholds:\n    coverage:\n      below: 0.7\n",
    );

    expect(problem.fix.command).toBe(
      "recognizer config --unset sensors.thresholds",
    );
    expect(problem.line).toContain(
      "sensors.crap.coverage_limit is already set",
    );
  });

  it("applying the migration fix leaves no thresholds key", () => {
    const published = loadKeys(
      fakeIo({
        sensorManifests: true,
        ...registeredPlugins([
          { kind: "sensor", name: "crap" },
          { kind: "sensor", name: "mutation" },
          { kind: "sensor", name: "structure" },
        ]),
        programs: structureInstalled().programs,
      }).io,
      ROOT,
    );
    const start =
      "sensors:\n  crap: {}\n  thresholds:\n    coverage:\n      below: 0.7\n    complexity:\n      above: 15\n";
    let text = start;

    for (const step of migrationOf(start).fix.command.split(" && ")) {
      const words = step.split(" ").slice(2);
      const outcome =
        words[0] === "--unset"
          ? unsetValue(text, published, words[1] as string)
          : setValue(text, published, words[0] as string, words[1] as string);

      expect(outcome.status).toBe("ok");

      text = (outcome as { text: string }).text;
    }

    expect(text).not.toContain("thresholds");
    expect(text).toContain("coverage_limit: 0.7");
    expect(
      configCodes(
        json(
          setup({
            config: text,
            onPath: ["recognizer-sense-crap", STRUCTURE_PROGRAM],
          }),
        ).report,
      ),
    ).toEqual([]);
  });

  it("gives no config-retired problem for this repository's own config", () => {
    const own = readFileSync(join(REPO, ".recognizer/config.yaml"), "utf8");

    expect(codes(json(setup({ config: own })).report)).not.toContain(
      "config:config-retired",
    );
  });

  it("never reports a fault twice", () => {
    const result = json(
      setup({
        config: "sensors:\n  structure:\n    hub_threshold: 2\n",
      }),
    );

    expect(codes(result.report)).toEqual(["config:config-retired"]);
  });
});

describe("retired keys are unsettable", () => {
  const published = loadKeys(
    fakeIo({
      ...registeredPlugins([{ kind: "sensor", name: "structure" }]),
      programs: structureInstalled().programs,
    }).io,
    ROOT,
  );
  const WHOLE_SECTIONS: Record<string, string> = {
    overlays: "overlays:\n  crap:\n    command: [x]\n",
    describer: 'describer:\n  command: [x]\n  version: "1"\n',
    install: "install:\n  recognizer-sense-crap: x\n",
  };
  const sampleFor = (path: string[]) =>
    path.length === 1
      ? (WHOLE_SECTIONS[path[0] as string] as string)
      : path
          .map(
            (step, index) =>
              `${"  ".repeat(index)}${step}:${
                index === path.length - 1
                  ? path[1] === "thresholds"
                    ? " off"
                    : path[2] === "warnings" || path[index - 1] === "warnings"
                      ? " true"
                      : " 1"
                  : ""
              }`,
          )
          .join("\n")
          .concat("\n");

  it.each(RETIRED_KEYS.map((retired) => [retired.path.join(".")]))(
    "unsets %s and doctor then reports none",
    (listed) => {
      const key = listed.replace("*", "crap");
      const path = key.split(".");
      const text = sampleFor(path);

      const outcome = unsetValue(text, published, key);

      expect(outcome.status).toBe("ok");

      const after = (outcome as { text: string }).text;

      expect(after).not.toMatch(path[path.length - 1] as string);

      const result = json(setup({ config: after }));

      expect(codes(result.report)).not.toContain("config:config-retired");
    },
  );

  it("reports a retired key not in the document as absent", () => {
    expect(
      unsetValue(
        "sensors:\n  crap:\n    threshold: 1\n",
        published,
        "overlays",
      ),
    ).toEqual({ status: "absent" });
    expect(
      unsetValue(
        "sensors:\n  structure:\n    warnings:\n      cycle: true\n",
        published,
        "sensors.structure.hub_threshold",
      ),
    ).toEqual({ status: "absent" });
  });

  it("still refuses an unknown key", () => {
    expect(
      unsetValue(
        "sensors:\n  crap:\n",
        published,
        "sensors.structure.nonsense",
      ),
    ).toMatchObject({ status: "refused" });
  });
});

describe("doctor: policy", () => {
  it("reports an invalid policy and makes no scan comparison", () => {
    const result = json(
      setup({ ...clean, policy: "unknown_thing: 1\n", cache: null }),
    );

    expect(codes(result.report)).toEqual(["policy:policy-invalid"]);
  });

  it("reports an unparseable policy", () => {
    const result = json(setup({ ...clean, policy: "a: [\n", cache: null }));

    expect(codes(result.report)).toEqual(["policy:policy-invalid"]);
  });

  it("reports a retired key as one policy-retired problem with the migration fix", () => {
    const result = json(
      setup({
        ...clean,
        policy:
          "components:\n  core: m0.py\nlevels: [core]\nuses:\n  core: []\n",
      }),
    );

    expect(result.report.areas[1].problems).toEqual([
      {
        severity: "problem",
        code: "policy-retired",
        subject: ".recognizer/policy.yaml",
        title: expect.any(String),
        line: "the policy uses retired keys: components, levels, uses",
        fix: {
          text: "recognizer policy --migrate",
          command: "recognizer policy --migrate",
        },
      },
    ]);
  });

  it("reports a retired key beside an unrelated invalid value as two problems", () => {
    const result = json(
      setup({
        ...clean,
        policy: "components:\n  core: m0.py\nforbid: [nope]\n",
      }),
    );

    expect(codes(result.report)).toEqual([
      "policy:policy-retired",
      "policy:policy-invalid",
    ]);
  });

  it("reports no folder problem for a folder the policy does not cover", () => {
    const cache = scanJson(
      0,
      0,
      {
        commit: COMMIT,
        modules: [
          { id: "m0.py", language: "python", kind: "module", members: [] },
          { id: "sub/x.py", language: "python", kind: "module", members: [] },
        ],
      },
      "  ",
    );
    const result = json(
      setup({ ...clean, policy: 'entry:\n  - "m0.py"\n', cache }),
    );

    expect(result.report.areas[1].problems).toEqual([]);
  });

  it("reports an entry matching no module", () => {
    const result = json(
      setup({
        ...clean,
        policy: 'entry:\n  - "m*.py"\n  - "nothing/*.py"\n',
      }),
    );

    expect(result.report.areas[1].problems).toMatchObject([
      {
        code: "policy-entry",
        subject: "nothing/*.py",
        fix: { command: "recognizer policy --unset entry 'nothing/*.py'" },
      },
    ]);
  });

  it("reports a forbid glob matching no module with a text fix", () => {
    const result = json(
      setup({
        ...clean,
        policy: 'forbid:\n  - "m*.py -> nothing/*.py"\n',
      }),
    );

    expect(result.report.areas[1].problems).toMatchObject([
      {
        code: "policy-forbid",
        subject: "nothing/*.py",
        fix: { command: null },
      },
    ]);
  });

  it("reports a missing scan with the scan fix and starts no scan", () => {
    const fake = setup({ ...clean, cache: null });
    const result = json(fake);

    expect(result.status).toBe(1);
    expect(result.report.areas[1].problems).toEqual([
      {
        severity: "problem",
        code: "scan-missing",
        subject: "python",
        title: expect.any(String),
        line: expect.stringContaining("no scan"),
        fix: { text: "recognizer scan", command: "recognizer scan" },
      },
    ]);
    expect(fake.calls.some((call) => call.command === PYTHON)).toBe(false);
  });

  it("reports a scan whose file hash differs from the file on disk", () => {
    const cache = scanJson(
      2,
      1,
      {
        commit: COMMIT,
        files: [{ path: "m0.py", hash: "0".repeat(64) }],
      },
      "  ",
    );
    const result = json(setup({ ...clean, cache }));

    expect(codes(result.report)).toEqual(["policy:scan-stale"]);
  });

  it("reports a scan taken at another commit as stale", () => {
    const cache = scanJson(2, 1, { commit: "other" }, "  ");

    expect(codes(json(setup({ ...clean, cache })).report)).toEqual([
      "policy:scan-stale",
    ]);
  });

  it("reports a dirty tree as a stale scan", () => {
    const result = json(setup({ ...clean, status: " M m0.py\n" }));
    const [problem] = result.report.areas[1].problems;

    expect(codes(result.report)).toEqual(["policy:scan-stale"]);
    expect(problem.line).toContain("uncommitted");
    expect(problem.fix.command).toBeNull();
  });

  it("says nothing of the policy when there is no policy file, even with no scan", () => {
    const result = json(setup({ ...clean, policy: null, cache: null }));

    expect(codes(result.report)).toEqual([]);
  });

  it("makes no comparison for a policy with no entry", () => {
    const result = json(
      setup({ ...clean, policy: "ignore: []\n", cache: null }),
    );

    expect(codes(result.report)).toEqual([]);
  });
});

describe("doctor: scanners", () => {
  it("reports a language no installed scanner claims", () => {
    const result = json(
      setup({ ...clean, scanner: false, env: { PATH: "/opt" } }),
    );

    expect(result.report.areas[2].problems).toEqual([
      {
        severity: "problem",
        code: "scanner-missing",
        subject: "scanners",
        title: expect.any(String),
        line: "no scanner is installed",
        fix: {
          text: "install a scanner that claims a language: recognizer plugins lists what is installed",
          command: null,
        },
      },
    ]);
  });

  it("accepts a language one installed scanner claims", () => {
    const result = json(setup(clean));

    expect(result.report.areas[2].problems).toEqual([]);
  });

  it("reports a config entry naming a scanner that is not installed", () => {
    const result = json(
      setup({
        ...clean,
        config: `${READY_SENSOR}scanners:\n  python: gone\n`,
      }),
    );

    expect(result.report.areas[2].problems).toMatchObject([
      {
        code: "scanner-missing",
        subject: "python",
        fix: { text: "install recognizer-scan-gone" },
      },
    ]);
  });

  it("checks nothing for a repository with no language", () => {
    const fake = fakeIo({ commit: COMMIT, scanners: { [PYTHON]: {} } });
    const result = json(fake);

    expect(result.report.areas[2].problems).toEqual([]);
  });
});

describe("doctor: sensors", () => {
  it("reports a gap with its own line and the help fix", () => {
    const fake = setup({ ...clean, gap: true });
    const result = json(fake);

    expect(result.report.areas[3].problems).toEqual([
      {
        severity: "problem",
        code: "sensor-gap",
        subject: "crap",
        title: expect.any(String),
        line: "crap has no coverage",
        fix: {
          text: "recognizer help sensors crap",
          command: "recognizer help sensors crap",
        },
      },
    ]);
    expect(
      fake.calls
        .filter((call) => call.command.startsWith("recognizer-sense-"))
        .every(
          (call) =>
            ["check", "manifest"].includes(call.args[0] ?? "") &&
            !call.args.includes("--run"),
        ),
    ).toBe(true);
  });

  it("gives the instruction when no install line is recorded", () => {
    const registered = registeredPlugins([{ kind: "sensor", name: "crap" }]);
    const result = json(
      setup({
        ...clean,
        onPath: [],
        manifestsAnswer: false,
        files: registered.files,
        env: registered.env,
      }),
    );

    expect(result.report.areas[3].problems[0].fix.text).toBe(
      "install recognizer-sense-crap, or remove its registration with recognizer plugin unregister crap",
    );
  });
});

describe("doctor: fix commands name the repository only when it was named", () => {
  it("adds --repository to a config fix and the scan positional", () => {
    const named = json(
      setup({
        config: "sensors:\n  structure:\n    hub_threshold: 1\n",
        policy: POLICY,
        cache: null,
      }),
      ROOT,
    );

    expect(named.report.areas[0].problems[0].fix.command).toBe(
      `recognizer config --unset sensors.structure.hub_threshold --repository ${ROOT}`,
    );
    expect(named.report.areas[1].problems[0].fix.command).toBe(
      `recognizer scan ${ROOT}`,
    );
  });

  it("quotes a path that holds a space", () => {
    const folder = "/my repo";
    const registered = registeredPlugins([
      { kind: "sensor", name: "structure" },
    ]);
    const fake = fakeIo({
      commit: COMMIT,
      env: registered.env,
      files: {
        ...registered.files,
        [`${folder}/.recognizer/config.yaml`]:
          "sensors:\n  structure:\n    hub_threshold: 1\n",
      },
      programs: structureInstalled().programs,
    });
    const result = json(fake, folder);

    expect(result.report.areas[0].problems[0].fix.command).toBe(
      "recognizer config --unset sensors.structure.hub_threshold --repository '/my repo'",
    );
  });
});

describe("doctor: usage", () => {
  it.each([
    [["doctor", "a", "b"]],
    [["doctor", "--bogus"]],
    [["doctor", "/nowhere"]],
  ])("%j exits 2", (argv) => {
    const fake = setup(clean);

    expect(run(argv, fake.io)).toBe(2);
  });
});

describe("doctor starts nothing costly and writes nothing", () => {
  const failing = {
    config: `${READY_SENSOR}  other:\n    command: [other-tool, --run]\n  structure:\n    hub_threshold: 1\ntests:\n  - name: unit\n    language: python\n    directory: .\n    command: pytest-should-not-run\n    coverage:\n      path: c.lcov\n      format: lcov\n`,
    policy: 'entry:\n  - "m0.py"\n',
    cache: null,
    scanner: false,
    gap: true,
  };

  it("runs only git, manifest and check, launches nothing, and leaves the files as they were", () => {
    const fake = setup(failing);
    const before = new Map(fake.files);
    const result = json(fake);

    expect(result.status).toBe(1);
    expect(codes(result.report).length).toBeGreaterThanOrEqual(3);
    expect(fake.calls.length).toBeGreaterThan(0);

    for (const call of fake.calls) {
      expect(
        call.command === "git" || call.command.startsWith("recognizer-sense-"),
      ).toBe(true);

      if (call.command.startsWith("recognizer-sense-")) {
        expect(["check", "manifest"]).toContain(call.args[0]);
        expect(call.args).not.toContain("--run");
      }
    }

    expect(
      fake.calls.some((call) => call.command.startsWith("recognizer-scan")),
    ).toBe(false);
    expect(
      fake.calls.some((call) => /describe|pytest/.test(call.command)),
    ).toBe(false);
    expect(fake.launches).toEqual([]);
    expect(fake.writes).toEqual([]);
    expect(fake.removed).toEqual([]);
    expect(fake.renames).toEqual([]);
    expect(fake.files).toEqual(before);
  });

  it("never runs a registered non-installed sensor", () => {
    const fake = setup({
      ...clean,
      config: "sensors:\n  other:\n    command: [other-tool, --run]\n",
    });

    json(fake);

    expect(fake.calls.length).toBeGreaterThan(0);
    expect(fake.calls.every((call) => call.command === "git")).toBe(true);
  });
});

describe("an unreadable git status", () => {
  it("treats an unreadable git status as a stale scan", () => {
    const fake = fakeIo({
      commit: COMMIT,
      statusFails: true,
      files: {
        [`${ROOT}/m0.py`]: "",
        [`${ROOT}/.recognizer/policy.yaml`]: "entry:\n  - m*.py\n",
        [CACHE]: current,
      },
      scanners: { [PYTHON]: {} },
    });

    const { report } = json(fake, ROOT);
    const policy = report.areas.find(
      (area: { name: string }) => area.name === "policy",
    );

    expect(
      policy.problems.map((problem: { line: string }) => problem.line),
    ).toContainEqual(
      expect.stringContaining("out of date with the working tree"),
    );
  });
});

describe("real content", () => {
  const empty = (name: string) => {
    const fake = fakeIo({
      commit: COMMIT,
      files: {
        [`${ROOT}/.recognizer/config.yaml`]: readFileSync(name, "utf8"),
      },
    });

    return JSON.parse((run(["doctor", "--json"], fake.io), fake.out()));
  };
  const invalid = join(REPO, "schema/config-examples/invalid");

  it("finds no config problem in the committed .recognizer/config.yaml", () => {
    expect(
      empty(join(REPO, ".recognizer/config.yaml")).areas[0].problems,
    ).toEqual([]);
  });

  it("covers every suite key in the committed config with the shipped sensors' published keys", () => {
    const published = JSON.parse(
      readFileSync(join(REPO, "fixtures/sensors/config-keys.json"), "utf8"),
    ).keys;

    expect(
      SuiteSettings.of(published).unpublishedKeys(
        parse(readFileSync(join(REPO, ".recognizer/config.yaml"), "utf8")),
      ),
    ).toEqual([]);
  });

  it.each(
    readdirSync(invalid).filter(
      (name) =>
        name.startsWith("sensors-retired-") || name === "overlays-retired.yaml",
    ),
  )("%s gives exactly one config-retired problem", (name) => {
    const [first, ...rest] = empty(join(invalid, name)).areas[0].problems;

    expect(rest).toEqual([]);
    expect(first.code).toBe("config-retired");
  });

  it("gives bad-yaml.yaml one config-yaml problem", () => {
    expect(
      empty(join(invalid, "bad-yaml.yaml")).areas[0].problems.map(
        (problem: { code: string }) => problem.code,
      ),
    ).toEqual(["config-yaml"]);
  });

  it("parses the committed fixtures/check policy with no policy-invalid problem", () => {
    const fake = fakeIo({
      commit: COMMIT,
      files: {
        [`${ROOT}/.recognizer/policy.yaml`]: readFileSync(
          join(REPO, "fixtures/check/.recognizer/policy.yaml"),
          "utf8",
        ),
      },
    });

    run(["doctor", "--json"], fake.io);

    expect(
      JSON.parse(fake.out()).areas[1].problems.map(
        (problem: { code: string }) => problem.code,
      ),
    ).not.toContain("policy-invalid");
  });
});

describe("doctor: unregistered plugins", () => {
  const ALL = ["recognizer-sense-crap", "recognizer-sense-mutation"];
  const TESTS =
    "tests:\n  - name: api\n    language: python\n    directory: .\n    command: x\n    coverage:\n      path: c\n      format: lcov\n";

  it("reports nothing when every installed plugin is registered", () => {
    const result = doctor(
      setup({
        config: "sensors:\n  crap: {}\n  mutation: {}\n",
        onPath: ALL,
      }),
      ROOT,
    );

    expect(result.status).toBe(0);
    expect(result.out).toContain("No problems");
    expect(result.out).not.toContain("unregistered");
  });

  it("reports nothing for an invalid config and skips both areas", () => {
    const result = json(
      setup({
        config: "sensors:\n  crap:\n    bogus: 1\n",
        onPath: ALL,
      }),
      ROOT,
    );
    const area = (name: string) =>
      result.report.areas.find((one: { name: string }) => one.name === name);

    expect(codes(result.report)).not.toContain("sensors:unregistered-plugin");
    expect(area("sensors").skipped).not.toBeNull();
    expect(area("describers").skipped).not.toBeNull();
  });

  it("reports nothing for an installed sensor with no config file", () => {
    const result = json(setup({ onPath: ALL }), ROOT);

    expect(codes(result.report)).toEqual([]);
  });

  it("reports nothing when the plugins are not installed", () => {
    const result = json(setup({ config: TESTS, onPath: [] }), ROOT);

    expect(codes(result.report)).toEqual([]);
  });
});
