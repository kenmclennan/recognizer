import { Warning } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { STRUCTURE_SENSOR_VERSION } from "../../sensor-structure/src/domain/measurement/structure/structure-settings.value-object.js";
import { StructureFindingFactory } from "./support/structure-finding-factory.js";
import { StructureMeasureFactory } from "./support/structure-measure-factory.js";
import { StructureResultFactory } from "./support/structure-result-factory.js";

describe("the structure finding factory", () => {
  it("builds a policy violation with one forbidden edge by default", () => {
    const violation = new StructureFindingFactory().violation();

    expect(violation.kind).toBe("rule-violation");
    expect(violation.severity).toBe("violation");
    expect(violation.principle).toBe("repository-policy");
    expect(violation.files).toHaveLength(1);
    expect(violation.dependencies).toEqual([
      expect.objectContaining({
        from: violation.files[0],
        kind: "depends",
        lines: [1],
        rules: [expect.objectContaining({ type: "forbid" })],
      }),
    ]);
  });

  it("gives each violation it builds its own id and file", () => {
    const factory = new StructureFindingFactory();
    const first = factory.violation();
    const second = factory.violation();

    expect(first.id).not.toBe(second.id);
    expect(first.files).not.toEqual(second.files);
  });

  it("starts a violation's edge at the file it is given", () => {
    const violation = new StructureFindingFactory().violation({
      files: ["shop/main.py"],
    });

    expect(violation.files).toEqual(["shop/main.py"]);
    expect(violation.dependencies?.[0]?.from).toBe("shop/main.py");
    expect(violation.id).toContain("shop/main.py");
  });

  it("builds a violation of the import it is given under the rule it is given", () => {
    const violation = new StructureFindingFactory().forbiddenImport(
      "app/orders/place.py",
      "app/billing/invoice.py",
      "app/orders/** -> app/billing/**",
    );

    expect(violation.files).toEqual(["app/orders/place.py"]);
    expect(violation.dependencies).toEqual([
      expect.objectContaining({
        from: "app/orders/place.py",
        to: "app/billing/invoice.py",
        rules: [{ type: "forbid", pattern: "app/orders/** -> app/billing/**" }],
      }),
    ]);
  });

  it("forbids exactly the import it is given when no rule is given", () => {
    const violation = new StructureFindingFactory().forbiddenImport(
      "shop/main.py",
      "shop/db.py",
    );

    expect(violation.dependencies?.[0]?.rules).toEqual([
      { type: "forbid", pattern: "shop/main.py -> shop/db.py" },
    ]);
  });

  it("cites the principle a violation is given", () => {
    const violation = new StructureFindingFactory().violation({
      principle: "dependency-inversion-principle",
    });

    expect(violation.principle).toBe("dependency-inversion-principle");
    expect(violation.citation).toBeDefined();
  });

  it.each([
    ["cycle", "levelization"],
    ["orphan", "dead-code"],
    ["unused_exports", "information-hiding"],
    ["private_imports", "information-hiding"],
    ["long_function", "small-functions"],
    ["duplication", "dont-repeat-yourself"],
    ["complexity", "cyclomatic-complexity-limit"],
  ] as const)(
    "builds a %s warning naming the %s principle",
    (kind, principle) => {
      const warning = new StructureFindingFactory().warning(kind);

      expect(warning).toBeInstanceOf(Warning);
      expect(warning.kind).toBe(kind);
      expect(warning.id.startsWith(`${kind}:`)).toBe(true);
      expect(warning.principle).toBe(principle);
      expect(warning.toFinding().severity).toBe("warning");
    },
  );

  it("builds a cycle warning when no kind is given", () => {
    expect(new StructureFindingFactory().warning().kind).toBe("cycle");
  });

  it("keys a warning on the file it is given", () => {
    const warning = new StructureFindingFactory().warning("orphan", {
      files: ["shop/legacy/helpers.py"],
    });

    expect(warning.id).toBe("orphan:shop/legacy/helpers.py");
    expect(warning.files).toEqual(["shop/legacy/helpers.py"]);
    expect(warning.summary).toContain("shop/legacy/helpers.py");
  });
});

describe("the structure measure factory", () => {
  it("builds an unconnected concrete module by default", () => {
    expect(new StructureMeasureFactory().module()).toEqual({
      id: expect.any(String),
      kind: "module",
      fan_in: 0,
      fan_out: 0,
      afferent: 0,
      efferent: 0,
      instability: null,
      abstractness: 0,
    });
  });

  it("builds a one-module folder with nothing exported by default", () => {
    expect(new StructureMeasureFactory().folder()).toEqual({
      id: expect.any(String),
      modules: 1,
      afferent: 0,
      efferent: 0,
      instability: null,
      exported_members: 0,
      abstract_members: 0,
      abstractness: null,
      distance: null,
    });
  });

  it("gives each module and folder it builds its own id", () => {
    const factory = new StructureMeasureFactory();
    const ids = [
      factory.module().id,
      factory.module().id,
      factory.folder().id,
      factory.folder().id,
    ];

    expect(new Set(ids).size).toBe(4);
  });

  it("takes named overrides", () => {
    const factory = new StructureMeasureFactory();

    expect(
      factory.module({ id: "shop/main.py", efferent: 2, instability: 1 }),
    ).toEqual(
      expect.objectContaining({
        id: "shop/main.py",
        efferent: 2,
        instability: 1,
      }),
    );
    expect(factory.folder({ id: "shop", distance: 0.5 })).toEqual(
      expect.objectContaining({ id: "shop", distance: 0.5 }),
    );
  });
});

describe("the structure result factory", () => {
  it("builds an empty structure result by default", () => {
    const result = new StructureResultFactory().result();

    expect(result.document.sensor).toEqual({
      name: "structure",
      version: STRUCTURE_SENSOR_VERSION,
    });
    expect(result.document.findings).toEqual([]);
    expect(result.document.inputs).toBeUndefined();
    expect(result.metrics).toEqual([]);
    expect(result.folder_metrics).toEqual([]);
  });

  it("lists findings before warnings, each warning as its finding", () => {
    const findings = new StructureFindingFactory();
    const violation = findings.violation();
    const warning = findings.warning("orphan");

    const result = new StructureResultFactory().result({
      findings: [violation],
      warnings: [warning],
    });

    expect(result.document.findings).toEqual([violation, warning.toFinding()]);
  });

  it("carries the measures, commit, settings and inputs it is given", () => {
    const measures = new StructureMeasureFactory();
    const module = measures.module();
    const folder = measures.folder();

    const result = new StructureResultFactory().result({
      metrics: [module],
      folderMetrics: [folder],
      commit: "abc",
      modified: true,
      settings: { long_function_limit: 40 },
      inputs: { "shop/main.py": "hash" },
    });

    expect(result.metrics).toEqual([module]);
    expect(result.folder_metrics).toEqual([folder]);
    expect(result.document.commit).toBe("abc");
    expect(result.document.modified).toBe(true);
    expect(result.document.settings).toEqual({ long_function_limit: 40 });
    expect(result.document.inputs).toEqual({ "shop/main.py": "hash" });
  });
});
