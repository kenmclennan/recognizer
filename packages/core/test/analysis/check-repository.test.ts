import { describe, expect, it } from "vitest";
import {
  Finding,
  MeasuredFiles,
  type Overlay,
  type Repository,
  type SensorFindings,
  Warning,
} from "../../src/index.js";
import type { Fakes } from "../fakes/container.js";
import { repositoryInLanguages } from "../fakes/files-in-languages.js";
import {
  BASELINE,
  breaching,
  checkPortsOf,
  checkRepository,
  requestOf,
  worldOf,
} from "./analysis-world.js";

const VIOLATION = Finding.stored({
  id: "rule-violation:a/x.py",
  kind: "rule-violation",
  severity: "violation",
  principle: "p",
  summary: "a/x.py imports b/y.py",
  files: ["a/x.py", "b/y.py"],
  dependencies: [
    {
      from: "a/x.py",
      to: "b/y.py",
      kind: "import",
      lines: [3],
      rules: [{ type: "forbid", pattern: "a/** -> b/**" }],
    },
  ],
});

function documentOf(
  name: string,
  repository: Repository,
  findings: Finding[],
): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c0ffee",
    modified: false,
    settings: {},
    findings,
    inputs: new MeasuredFiles(repository, null).inputs(),
  };
}

function hold(
  fakes: Fakes,
  name: string,
  repository: Repository,
  findings: Finding[] = [],
): void {
  fakes.catalog.named.push(name);
  fakes.findings.stored.set(name, {
    name,
    status: "read",
    document: documentOf(name, repository, findings),
  });
}

function overlayOf(repository: Repository, values: Overlay["values"]): Overlay {
  return {
    overlay_version: 2,
    commit: "c0ffee",
    modified: false,
    producer: { name: "sizes", version: "1" },
    metrics: Object.keys(values).map((name) => ({
      name,
      type: "count" as const,
      granularity: "module" as const,
      bad: "high" as const,
    })),
    values,
    inputs: new MeasuredFiles(repository, null).inputs(),
  };
}

describe("checkRepository", () => {
  it("check reads stored findings and never measures", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");

    hold(fakes, "sizes", repository, [VIOLATION]);
    fakes.findings.storedOverlays.set("sizes", {
      name: "sizes",
      status: "read",
      overlay: overlayOf(repository, { lines: { "a/x.py": 12, "b/y.py": 4 } }),
    });

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.sensors).toEqual([{ name: "sizes", status: "ran" }]);
    expect(fakes.sensors.ran).toEqual([]);
    expect(fakes.findings.saved).toEqual([]);
    expect(report.measured).toBe(true);
    expect(report.metrics).toEqual([
      { id: "a/x.py", kind: "module", lines: 12 },
      { id: "b/y.py", kind: "module", lines: 4 },
    ]);
    expect(report.folderMetrics).toBeNull();
  });

  it("check reports a sensor's unmeasured parts and still measures", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");
    const parts = [{ part: "one", reason: "r" }];

    hold(fakes, "sizes", repository);
    fakes.findings.stored.set("sizes", {
      name: "sizes",
      status: "read",
      document: {
        ...documentOf("sizes", repository, []),
        unmeasuredParts: parts,
      },
    });

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.unmeasuredParts).toEqual([{ sensor: "sizes", ...parts[0] }]);
    expect(report.measured).toBe(true);
    expect(report.exit).toBe(0);
  });

  it("check marks a never-run sensor not measured and reports measured false", () => {
    const { fakes, say, said } = worldOf();

    fakes.catalog.named.push("sizes");

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      breaching("c0ffee"),
    );

    expect(report.sensors).toEqual([
      { name: "sizes", status: "missing", measured: false },
    ]);
    expect(report.measured).toBe(false);
    expect(report.notMeasured).toEqual([{ sensor: "sizes", state: "missing" }]);
    expect(report.metrics).toBeNull();
    expect(report.folderMetrics).toBeNull();
    expect(report.exit).toBe(0);
    expect(said).toContain(
      "not measured: sizes has no current results (missing): run recognizer scan --sense sizes\n",
    );
  });

  it("reports a new violation and exits 1", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");

    hold(fakes, "structure", repository, [VIOLATION]);

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.ranked?.violations).toHaveLength(1);
    expect(report.ranked?.new).toHaveLength(1);
    expect(report.exit).toBe(1);
  });

  it("a baselined violation is not new", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");

    hold(fakes, "structure", repository, [VIOLATION]);
    fakes.baseline.baselines.set(BASELINE, [
      { from: "a/x.py", to: "b/y.py", kind: "import" },
    ]);

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.ranked?.violations).toHaveLength(1);
    expect(report.ranked?.new).toHaveLength(0);
    expect(report.exit).toBe(0);
  });

  it("a baseline entry with no matching violation is fixed", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");
    const gone = { from: "a/gone.py", to: "b/y.py", kind: "import" };

    hold(fakes, "structure", repository, [VIOLATION]);
    fakes.baseline.baselines.set(BASELINE, [
      { from: "a/x.py", to: "b/y.py", kind: "import" },
      gone,
    ]);

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.ranked?.violations).toHaveLength(1);
    expect(report.ranked?.fixed).toEqual([gone]);
  });

  it("stale and failed sensors refuse --init-baseline", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");
    const stale = documentOf("crap", repository, [
      Finding.stored({
        id: "x",
        kind: "crap",
        severity: "warning",
        principle: "p",
        summary: "s",
        files: ["a/x.py"],
      }),
    ]);

    fakes.catalog.named.push("crap", "mutation");
    fakes.findings.stored.set("crap", {
      name: "crap",
      status: "read",
      document: { ...stale, inputs: { "a/x.py": "other" } },
    });
    fakes.findings.stored.set("mutation", {
      name: "mutation",
      status: "invalid",
      reason: "not JSON",
    });

    expect(() =>
      checkRepository(
        checkPortsOf(fakes),
        say,
        requestOf({
          flags: { baseline: undefined, update: false, init: true },
        }),
        repository,
      ),
    ).toThrow(
      "--init-baseline refused: crap has out of date results\n--init-baseline refused: mutation has invalid results\nrerun them with recognizer scan --sense crap,mutation, then run --init-baseline again",
    );
    expect(fakes.baseline.baselines.size).toBe(0);
  });

  it("--init-baseline is refused when structure results are stale", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");

    hold(fakes, "structure", repository, [VIOLATION]);
    fakes.findings.stored.set("structure", {
      name: "structure",
      status: "read",
      document: {
        ...documentOf("structure", repository, [VIOLATION]),
        inputs: undefined,
      },
    });

    expect(() =>
      checkRepository(
        checkPortsOf(fakes),
        say,
        requestOf({
          flags: { baseline: undefined, update: false, init: true },
        }),
        repository,
      ),
    ).toThrow("--init-baseline refused: structure has stale results");
  });

  it("keeps hidden violation keys and sensor statuses from gathered files", () => {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");
    const hidden = Finding.stored({
      id: "crap-violation:a/x.py",
      kind: "crap",
      severity: "violation",
      principle: "p",
      summary: "s",
      files: ["a/x.py"],
    });

    fakes.catalog.named.push("crap", "mutation");
    fakes.baseline.baselines.set(BASELINE, [{ id: "crap-violation:a/x.py" }]);
    fakes.findings.stored.set("crap", {
      name: "crap",
      status: "read",
      document: {
        ...documentOf("crap", repository, [hidden]),
        inputs: { "a/x.py": "other" },
      },
    });
    fakes.findings.stored.set("mutation", {
      name: "mutation",
      status: "read",
      document: {
        ...documentOf("mutation", repository, []),
        inputs: undefined,
      },
    });

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    expect(report.ranked).not.toBeNull();
    expect(report.ranked?.fixed).toEqual([]);
    expect(report.sensors.map((one) => one.name)).toEqual(["crap", "mutation"]);
  });
});

describe("checkRepository warnings", () => {
  function withWarnings() {
    const { fakes, say } = worldOf();
    const repository = breaching("c0ffee");

    hold(fakes, "crap", repository, [
      Finding.stored({
        id: "coverage:a/x.py",
        kind: "coverage",
        severity: "warning",
        principle: "p",
        summary: "s",
        files: ["a/x.py"],
      }),
    ]);
    hold(fakes, "structure", repository, [
      Finding.stored({
        id: "orphan:a/x.py",
        kind: "orphan",
        severity: "warning",
        principle: "p",
        summary: "nothing imports a/x.py",
        files: ["a/x.py"],
      }),
      Finding.stored({
        id: "crap:a/x.py",
        kind: "crap",
        severity: "warning",
        principle: "p",
        summary: "not a structure warning",
        files: ["a/x.py"],
      }),
    ]);

    return { fakes, say, repository };
  }

  it("reports a structure warning as a Warning entity", () => {
    const { fakes, say, repository } = withWarnings();
    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );
    const orphan = report.warnings.find(
      (one) => one.value instanceof Warning && one.value.kind === "orphan",
    );
    const coverage = report.warnings.find(
      (one) => one.type === "finding" && one.value.kind === "coverage",
    );
    const crapKind = report.warnings.find(
      (one) => one.type === "finding" && one.value.kind === "crap",
    );

    expect(report.warnings.length).toBeGreaterThan(0);
    expect(orphan?.type).toBe("warning");
    expect(orphan?.value).toBeInstanceOf(Warning);
    expect(coverage?.type).toBe("finding");
    expect(crapKind?.type).toBe("finding");
  });

  it("narrows warnings to the named files", () => {
    const run = (named: string[]) => {
      const { fakes, say, repository } = withWarnings();

      return checkRepository(
        checkPortsOf(fakes),
        say,
        requestOf({ named }),
        repository,
      ).warnings.filter(
        (one) => one.type === "warning" && one.value.kind === "orphan",
      );
    };

    expect(run(["a/x.py"]).map((one) => one.value.files)).toEqual([["a/x.py"]]);
    expect(run(["b/y.py"])).toEqual([]);
  });
});

describe("checkRepository unknown files", () => {
  const scan = () =>
    repositoryInLanguages({
      "a/x.swift": "swift",
      "a/y.swift": "swift",
      "b/z.zig": "zig",
      "b/ok.py": "python",
    });

  const run = (
    over: Parameters<typeof requestOf>[0] = {},
    repository: Repository = scan(),
  ) => {
    const { fakes, say } = worldOf();

    return checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(over),
      repository,
    );
  };

  it("reports files of an unpublished language", () => {
    expect(run().unknownFiles).toEqual({
      languages: ["swift", "zig"],
      files: ["a/x.swift", "a/y.swift", "b/z.zig"],
    });
  });

  it("narrows unknown files to the named files", () => {
    expect(run({ named: ["a/x.swift", "b/ok.py"] }).unknownFiles).toEqual({
      languages: ["swift"],
      files: ["a/x.swift"],
    });
    expect(run({ named: ["b/ok.py"] }).unknownFiles).toBeNull();
  });

  it("reports none when every language is published", () => {
    expect(
      run({}, repositoryInLanguages({ "b/ok.py": "python" })).unknownFiles,
    ).toBeNull();
  });

  it("exits as it does for the same scan with the language published", () => {
    const unpublished = run(
      {},
      repositoryInLanguages({ "a/x.swift": "swift" }),
    );
    const published = run({}, repositoryInLanguages({ "a/x.py": "python" }));

    expect(unpublished.unknownFiles).not.toBeNull();
    expect(unpublished.exit).toBe(published.exit);
  });
});

describe("checkRepository partly checked languages", () => {
  const scan = () =>
    repositoryInLanguages({
      "b/ok.py": "python",
      "a/also.py": "python",
      "c/skip.swift": "swift",
    });

  const run = (over: Parameters<typeof requestOf>[0] = {}) => {
    const { fakes, say } = worldOf();

    return checkRepository(checkPortsOf(fakes), say, requestOf(over), scan());
  };

  it("reports a language whose scanner lacks a kind", () => {
    const { partlyChecked } = run();

    expect(partlyChecked[0]?.files.length).toBeGreaterThan(0);
    expect(partlyChecked).toEqual([
      {
        language: "python",
        unchecked: ["supertype"],
        files: ["a/also.py", "b/ok.py"],
      },
    ]);
  });

  it("narrows to the named files", () => {
    expect(run({ named: ["b/ok.py"] }).partlyChecked).toEqual([
      { language: "python", unchecked: ["supertype"], files: ["b/ok.py"] },
    ]);
    expect(run({ named: ["c/skip.swift"] }).partlyChecked).toEqual([]);
  });
});

describe("checkRepository registered sensors", () => {
  function withSensor() {
    const { fakes, say, said } = worldOf();
    const repository = breaching("c0ffee");

    fakes.sensors.installed.set("mine", {
      name: "mine",
      runsTests: true,
      held: false,
    });
    hold(fakes, "mine", repository);
    fakes.sensors.suites.push("unit");

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      repository,
    );

    return {
      status: report.sensors.find((one) => one.name === "mine"),
      said,
    };
  }

  it("stays ran and silent for a registered sensor with configured suites", () => {
    const { status, said } = withSensor();

    expect(status?.status).toBe("ran");
    expect(said).toEqual([]);
  });

  it("leaves a missing sensor missing", () => {
    const { fakes, say } = worldOf();

    fakes.sensors.installed.set("mine", {
      name: "mine",
      runsTests: true,
      held: false,
    });
    fakes.catalog.named.push("mine");
    fakes.sensors.suites.push("unit");

    const report = checkRepository(
      checkPortsOf(fakes),
      say,
      requestOf(),
      breaching("c0ffee"),
    );

    expect(report.sensors.find((one) => one.name === "mine")?.status).toBe(
      "missing",
    );
  });
});
