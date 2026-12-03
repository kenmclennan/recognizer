import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MeasuredFiles, PolicyCheck, ViolationRanking } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  parseBaseline,
  serialiseBaseline,
} from "../../src/adapters/filesystem/baseline-adapter.js";
import { sensorFindingsDocument } from "../../src/adapters/filesystem/findings-translator.js";
import { validateFindings } from "../../src/findings-document.js";
import { parsePolicy, validateScan } from "../../src/index.js";
import { REPO } from "../helpers.js";
import { repositoryFrom } from "../repository-from.js";
import { StructureFindingFactory } from "../support/structure-finding-factory.js";
import { StructureResultFactory } from "../support/structure-result-factory.js";

const EXAMPLES = join(REPO, "schema/findings-examples");

function fixture(name: string) {
  const dir = join(REPO, "fixtures", name);
  const read = (path: string) => readFileSync(join(dir, path), "utf8");

  return {
    scan: repositoryFrom(validateScan(JSON.parse(read("scan.json")))),
    policy: parsePolicy(read(".recognizer/policy.yaml")),
    baselineText: read(".recognizer/baselines/violations.json"),
  };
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
    const inputs = { "a.py": "a".repeat(64) };
    const translated = sensorFindingsDocument(
      new StructureResultFactory().result({ inputs }).document,
    );

    expect(translated.findings_version).toBe(2);
    expect(translated.inputs).toEqual(inputs);
    expect(translated.tests).toBeUndefined();
  });
});

describe("translating a structure result", () => {
  it("produces a document that validates against the schema", () => {
    const findings = new StructureFindingFactory();
    const { document } = new StructureResultFactory().result({
      commit: "abc",
      findings: [findings.violation()],
      warnings: [
        findings.warning("cycle"),
        findings.warning("orphan"),
        findings.warning("long_function"),
      ],
      inputs: { "a.py": "a".repeat(64) },
    });

    expect(() =>
      validateFindings(sensorFindingsDocument(document), {
        name: "structure",
      }),
    ).not.toThrow();
  });
});
