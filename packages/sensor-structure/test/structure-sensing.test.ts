import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COMPLEXITY_LIMIT,
  FindingNotes,
  LONG_FUNCTION,
  PluginName,
  PolicyCheck,
  Repository,
  type ViolatedRule,
  ViolationId,
} from "@recognizer/core";
import { parsePolicy, principleOf, validateScan } from "recognizer";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { repositoryFrom } from "../../cli/test/repository-from.js";
import { OrphanFindings } from "../src/domain/measurement/structure/orphan-findings.value-object.js";
import { StructureSensing } from "../src/domain/measurement/structure/structure-sensing.value-object.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../src/domain/measurement/structure/structure-settings.value-object.js";
import { ViolationPrinciple } from "../src/domain/measurement/structure/violation-principle.value-object.js";

const CONTEXT = {
  sensor: PluginName.of("structure"),
  commit: "abc",
  modified: false,
};

function violationOfExpected(one: { from: string; rule: ViolatedRule }) {
  return ViolationId.ofViolation({ file: one.from, rule: one.rule }).value;
}

function fixture(name: string) {
  const dir = join(REPO, "fixtures", name);
  const read = (path: string) => readFileSync(join(dir, path), "utf8");

  return {
    scan: repositoryFrom(validateScan(JSON.parse(read("scan.json")))),
    policy: parsePolicy(read(".recognizer/policy.yaml")),
    expected: (file: string) => JSON.parse(read(file)),
  };
}

function sense(name: string, cycle = true) {
  const { scan, policy } = fixture(name);

  return new StructureSensing(
    scan,
    policy,
    {
      duplication: false,
      entry_points: [],
      entry_annotations: [],
      warnings: {
        cycle,
        orphan: cycle,
        unused_exports: false,
        private_imports: true,
        long_function: true,
        complexity: false,
      },
      long_function_limit: LONG_FUNCTION,
      complexity_limit: COMPLEXITY_LIMIT,
    },
    BEHAVIOUR,
  ).sense(CONTEXT);
}

describe("structureSensor ids", () => {
  it("gives the same ids for the same evidence on every run", () => {
    const first = sense("check-warnings").document.findings.map((f) => f.id);
    const second = sense("check-warnings").document.findings.map((f) => f.id);

    expect(second).toEqual(first);
  });

  it("gives the same cycle ids when the scans are reordered", () => {
    const { scan, policy } = fixture("check-warnings");
    const other = Repository.of({ ...scan, files: [...scan.files].reverse() });
    const ids = (scans: typeof scan) =>
      new StructureSensing(scans, policy, DEFAULT_STRUCTURE_SETTINGS, BEHAVIOUR)
        .sense(CONTEXT)
        .document.findings.filter((f) => f.kind === "cycle")
        .map((f) => f.id);

    expect(ids(other)).toEqual(ids(scan));
  });

  it("records the current sensor version", () => {
    expect(sense("check-warnings").document.sensor.version).toBe("23");
  });

  it("changes only orphan findings when the scan carries test imports", () => {
    const { scan, policy } = fixture("check-warnings");
    const orphan = sense("check-warnings").document.findings.find(
      (f) => f.kind === "orphan",
    );
    const to = orphan?.files[0] as string;
    const withTests = Repository.of({
      ...scan,
      testImports: [{ from: "tests/test_x.py", to }],
    });
    const run = (scans: typeof scan) =>
      new StructureSensing(
        scans,
        policy,
        DEFAULT_STRUCTURE_SETTINGS,
        BEHAVIOUR,
      ).sense(CONTEXT).document.findings;
    const other = (findings: ReturnType<typeof run>) =>
      findings.filter((f) => f.kind !== "orphan");

    expect(other(run(withTests))).toEqual(other(run(scan)));
    expect(
      run(withTests)
        .filter((f) => f.kind === "orphan")
        .map((f) => f.id),
    ).toEqual(
      run(scan)
        .filter((f) => f.kind === "orphan")
        .map((f) => f.id),
    );
    expect(run(withTests).find((f) => f.id === orphan?.id)?.fixPattern).toBe(
      "move-orphan-to-tests",
    );
  });

  it("leaves a switched-off warning out and still reports metrics", () => {
    const off = sense("check-warnings", false);

    expect(
      off.document.findings.filter((f) => f.severity === "warning"),
    ).toEqual([]);
    expect(off.metrics.length).toBeGreaterThan(0);
    expect(off.document.settings).toEqual({
      entry_points: [],
      entry_annotations: [],
      warnings: {
        cycle: false,
        orphan: false,
        unused_exports: false,
        private_imports: true,
        long_function: true,
        complexity: false,
      },
      long_function_limit: LONG_FUNCTION,
    });
  });
});

describe("structureSensor over the committed fixtures", () => {
  it("finds the five violations fixtures/check lists, by id", () => {
    const expected = fixture("check").expected("expected.json");
    const found = sense("check").document.findings.filter(
      (f) => f.severity === "violation",
    );

    expect(found.map((f) => f.id)).toEqual(
      expected.violations.map(violationOfExpected),
    );
    expect(found).toHaveLength(4);
  });

  it("finds the violation and cycle fixtures/check-warnings lists, by id", () => {
    const found = sense("check-warnings").document.findings.map((f) => f.id);

    const expected = fixture("check-warnings").expected("expected-policy.json");

    expect(found).toContain(violationOfExpected(expected.violations[0]));
    expect(found).toContain("cycle:app/domain/money.py,app/domain/order.py");
    expect(found.filter((id) => id.startsWith("rule-violation:"))).toHaveLength(
      1,
    );
  });
});

describe("grouped violation records", () => {
  it("writes one record per module and rule with an edge per import", () => {
    const edges = [
      { from: "d/a.py", to: "x/m1.py", kind: "depends", line: 3 },
      { from: "d/a.py", to: "x/m2.py", kind: "depends", line: 7 },
    ];
    const scan = repositoryFrom({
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
      modules: ["d/a.py", "x/m1.py", "x/m2.py"].map((id) => ({
        id,
        language: "python",
        kind: "module",
        members: [],
      })),
      edges,
      foreign: [],
    });
    const policy = parsePolicy("forbid:\n  - d/** -> x/**\n");
    const document = new StructureSensing(
      scan,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT).document;
    const found = document.findings.filter((f) => f.kind === "rule-violation");
    const rule = { type: "forbid", pattern: "d/** -> x/**" };

    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe("rule-violation:forbid d/** -> x/**:d/a.py");
    expect(found[0]?.files).toEqual(["d/a.py"]);
    expect(found[0]?.dependencies).toEqual([
      {
        from: "d/a.py",
        to: "x/m1.py",
        kind: "depends",
        lines: [3],
        rules: [rule],
      },
      {
        from: "d/a.py",
        to: "x/m2.py",
        kind: "depends",
        lines: [7],
        rules: [rule],
      },
    ]);
    expect(found[0]?.summary).toBe(
      "depends on x/m1.py at line 3; depends on x/m2.py at line 7",
    );
  });
});

describe("the principle each finding cites", () => {
  const cited = (name: string, kind: string) =>
    sense(name).document.findings.filter((f) => f.kind === kind);

  it("cites levelization on a cycle", () => {
    const [cycle] = cited("check-warnings", "cycle");

    expect(cycle).toMatchObject(principleOf("levelization"));
  });

  it("cites the repository policy on a violation of the migrated check-warnings policy", () => {
    const found = cited("check-warnings", "rule-violation");

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject(principleOf("repository-policy"));
  });

  it("cites the repository policy, with no citation key, on forbid violations", () => {
    const found = cited("check", "rule-violation").filter((finding) =>
      finding.dependencies?.[0]?.rules?.every((rule) => rule.type === "forbid"),
    );

    expect(found.length).toBeGreaterThan(0);

    for (const finding of found) {
      expect(finding.principle).toBe("repository-policy");
      expect("citation" in finding).toBe(false);
    }
  });

  it("cites by the rules on each edge in the check fixture", () => {
    for (const finding of cited("check", "rule-violation")) {
      const level = finding.dependencies?.[0]?.rules?.some(
        (rule) => rule.type === "level",
      );

      expect(finding.principle).toBe(
        level ? "dependency-inversion-principle" : "repository-policy",
      );
      expect("citation" in finding).toBe(level);
    }
  });
});

describe("the modules the structure sensor measures", () => {
  it("equals the ids of the metrics the sensor reports", () => {
    const { scan, policy } = fixture("check");
    const { metrics } = new StructureSensing(
      scan,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect([...new PolicyCheck(scan, policy).keptGraph().ids].sort()).toEqual(
      metrics.map((metric) => metric.id).sort(),
    );
  });
});

describe("structure sensor inputs", () => {
  it("records the inputs and no tests", () => {
    const result = sense("check-warnings");

    expect(result.document.inputs).toBeDefined();
    expect(result.document.tests).toBeUndefined();
  });
});

describe("the principle a rule violation cites", () => {
  const level = { type: "level", fromLevel: "a", toLevel: "b" } as const;
  const uses = {
    type: "uses",
    fromComponent: "a",
    toComponent: "b",
  } as const;
  const forbid = { type: "forbid", pattern: "* -> *" } as const;

  it("is the Dependency Inversion Principle when any rule is a level", () => {
    expect(new ViolationPrinciple([level]).name()).toBe(
      "dependency-inversion-principle",
    );
    expect(new ViolationPrinciple([uses, level]).name()).toBe(
      "dependency-inversion-principle",
    );
  });

  it("is the repository policy when every rule is uses or forbid", () => {
    expect(new ViolationPrinciple([uses]).name()).toBe("repository-policy");
    expect(new ViolationPrinciple([uses, forbid]).name()).toBe(
      "repository-policy",
    );
  });
});

function findingsByModule(
  scan: Repository,
  policy: ReturnType<typeof parsePolicy> | null,
) {
  const { document } = new StructureSensing(
    scan,
    policy,
    {
      duplication: false,
      entry_points: [],
      entry_annotations: [],
      warnings: {
        cycle: true,
        orphan: true,
        unused_exports: false,
        private_imports: true,
        long_function: true,
        complexity: false,
      },
      long_function_limit: LONG_FUNCTION,
      complexity_limit: COMPLEXITY_LIMIT,
    },
    BEHAVIOUR,
  ).sense(CONTEXT);

  return new FindingNotes([document], []).byModule();
}

describe("FindingNotes over the structure document", () => {
  it("reports only warnings when there is no policy", () => {
    const { scan } = fixture("check-warnings");
    const found = findingsByModule(scan, null);

    expect(
      [...found.values()].flat().every((f) => f.severity === "warning"),
    ).toBe(true);
    expect(found.size).toBeGreaterThan(0);
  });

  it("drops modules the policy ignores", () => {
    const { scan, policy } = fixture("check-warnings");
    const ignoring = parsePolicy(
      `${readFileSync(join(REPO, "fixtures/check-warnings/.recognizer/policy.yaml"), "utf8")}\nignore: [app/domain/**]\n`,
    );

    expect(findingsByModule(scan, policy).has("app/domain/money.py")).toBe(
      true,
    );
    expect(findingsByModule(scan, ignoring).has("app/domain/money.py")).toBe(
      false,
    );
  });
});

describe("orphan findings under the committed fixtures/check policy", () => {
  const POLICY_TEXT = readFileSync(
    join(REPO, "fixtures/check/.recognizer/policy.yaml"),
    "utf8",
  );
  const WITH_TOOL = POLICY_TEXT.replace(
    "  - shop/main.py\n",
    "  - shop/main.py\n  - shop/tool.py\n",
  );
  const document = JSON.parse(
    readFileSync(join(REPO, "fixtures/check/scan.json"), "utf8"),
  );

  it("keeps the orphan warnings, and an entry path stays unflagged", () => {
    const orphans = new OrphanFindings(
      repositoryFrom(document),
      parsePolicy(POLICY_TEXT),
      BEHAVIOUR,
    )
      .warnings([], [])
      .map((finding) => finding.id);

    expect(orphans).toEqual([
      "orphan:shop/adapters/sql_store.py",
      "orphan:shop/domain/money.py",
    ]);
    expect(orphans).not.toContain("orphan:shop/main.py");
  });

  it("flags a lonely module until the policy lists it as an entry", () => {
    const lonely = (policyText: string) =>
      new OrphanFindings(
        repositoryFrom({
          ...document,
          modules: [
            ...document.modules,
            {
              id: "shop/tool.py",
              language: "python",
              kind: "module",
              members: [],
            },
          ],
        }),
        parsePolicy(policyText),
        BEHAVIOUR,
      )
        .warnings([], [])
        .map((finding) => finding.id);

    expect(WITH_TOOL).not.toBe(POLICY_TEXT);
    expect(lonely(POLICY_TEXT)).toContain("orphan:shop/tool.py");
    expect(lonely(WITH_TOOL)).not.toContain("orphan:shop/tool.py");
  });
});
