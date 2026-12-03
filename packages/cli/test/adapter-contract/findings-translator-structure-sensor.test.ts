import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COMPLEXITY_LIMIT,
  DEFAULT_STRUCTURE_SETTINGS,
  LONG_FUNCTION,
  MeasuredFiles,
  PluginName,
  PolicyCheck,
  Repository,
  StructureSensing,
  type ViolatedRule,
  ViolationId,
  ViolationRanking,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  parseBaseline,
  serialiseBaseline,
} from "../../src/adapters/filesystem/baseline-adapter.js";
import { sensorFindingsDocument } from "../../src/adapters/filesystem/findings-translator.js";
import { validateFindings } from "../../src/findings-document.js";
import { parsePolicy, principleOf, validateScan } from "../../src/index.js";
import { REPO } from "../helpers.js";
import { BEHAVIOUR } from "../language-behaviour-fixture.js";
import { repositoryFrom } from "../repository-from.js";

const EXAMPLES = join(REPO, "schema/findings-examples");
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
    baselineText: read(".recognizer/baselines/violations.json"),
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

describe("findings schema examples", () => {
  it.each(readdirSync(join(EXAMPLES, "valid")))("accepts %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid", file), "utf8"),
    );

    expect(() => validateFindings(value)).not.toThrow();
  });

  it.each(readdirSync(join(EXAMPLES, "invalid")))("rejects %s", (file) => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "invalid", file), "utf8"),
    );

    expect(() => validateFindings(value)).toThrow();
  });

  it("rejects a record whose evidence carries used_by, which only that property makes invalid", () => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid/structure.json"), "utf8"),
    );

    value.findings[0].evidence = {
      modules: ["a.py"],
      used_by: [{ module: "b.py", names: [] }],
    };

    expect(() => validateFindings(value)).toThrow(/additional properties/);

    delete value.findings[0].evidence.used_by;

    expect(() => validateFindings(value)).not.toThrow();
  });

  it("rejects a document from another sensor or commit when told what to expect", () => {
    const value = JSON.parse(
      readFileSync(join(EXAMPLES, "valid/empty.json"), "utf8"),
    );

    expect(() => validateFindings(value, { name: "other" })).toThrow(/sensor/);
    expect(() => validateFindings(value, { commit: "zzz" })).toThrow(/commit/);
  });
});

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

  it("produces a document that validates against the schema", () => {
    expect(() =>
      validateFindings(sensorFindingsDocument(sense("check").document), {
        name: "structure",
      }),
    ).not.toThrow();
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

describe("baseline compatibility", () => {
  it("reads the committed fixtures/check baseline against the new ids", () => {
    const { baselineText, scan, policy } = fixture("check");
    const baseline = parseBaseline(baselineText);
    const ranked = ViolationRanking.against(
      new PolicyCheck(scan, policy).violations(),
      baseline,
    );

    expect(baseline).toHaveLength(2);
    expect(ranked.violations).toHaveLength(4);
    expect(ranked.new).toHaveLength(4);
    expect(ranked.fixed).toEqual([
      {
        from: "shop/application/place.py",
        to: "shop/adapters/sql_store.py",
        kind: "depends",
      },
    ]);
  });

  it("reads the committed fixtures/check-warnings baseline against the new ids", () => {
    const { baselineText, scan, policy } = fixture("check-warnings");
    const baseline = parseBaseline(baselineText);
    const ranked = ViolationRanking.against(
      new PolicyCheck(scan, policy).violations(),
      baseline,
    );

    expect(baseline).toHaveLength(1);
    expect(ranked.violations).toHaveLength(1);
    expect(ranked.new).toEqual([]);
    expect(ranked.fixed).toEqual([]);
  });

  it.each(["check", "check-warnings"])(
    "serialises the %s baseline byte for byte",
    (name) => {
      const { baselineText } = fixture(name);

      expect(serialiseBaseline(parseBaseline(baselineText))).toBe(baselineText);
    },
  );
});

describe("the modules the structure sensor measures", () => {
  it("lists the modules the sensor measures, leaving out an ignored one", () => {
    const { scan, policy } = fixture("check");
    const withPolicy = new PolicyCheck(scan, policy).keptGraph().ids;
    const without = new PolicyCheck(scan, null).keptGraph().ids;

    expect(withPolicy.has("shop/main.py")).toBe(true);
    expect(withPolicy.has("tests/test_order.py")).toBe(false);
    expect(without.has("tests/test_order.py")).toBe(true);
  });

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
  const scanWith = (files: { path: string; hash: string }[]) =>
    repositoryFrom({
      modules: [{ id: "a.py" }, { id: "b.py" }, { id: "c.py" }],
      files,
    });

  it("maps each hashed module to the scan's hash and omits one with no files entry", () => {
    const inputs = new MeasuredFiles(
      scanWith([
        { path: "b.py", hash: "b".repeat(64) },
        { path: "a.py", hash: "a".repeat(64) },
      ]),
      null,
    ).inputs();

    expect(inputs).toEqual({
      "a.py": "a".repeat(64),
      "b.py": "b".repeat(64),
    });
    expect(Object.keys(inputs)).toEqual(["a.py", "b.py"]);
  });

  it("writes findings version 2 with the inputs and no tests", () => {
    const result = sense("check-warnings");

    expect(sensorFindingsDocument(result.document).findings_version).toBe(2);
    expect(result.document.inputs).toBeDefined();
    expect(result.document.tests).toBeUndefined();
  });
});
