import { describe, expect, it } from "vitest";
import {
  Baseline,
  Finding,
  FolderStandings,
  type HealthDisc,
  HealthDiscs,
  ModuleStandings,
  type Principle,
  type SensorFindings,
  SensorResult,
} from "../../src/index.js";

const MODULES = ["a.py", "b.py", "c.py", "d.py"];

function violation(from: string, to: string): Finding {
  return Finding.stored({
    id: `violation:${from}->${to}`,
    kind: "rule-violation",
    severity: "violation",
    principle: "dependency-rule",
    summary: `depends on ${to} at line 1`,
    files: [from],
    dependencies: [
      {
        from,
        to,
        kind: "depends",
        lines: [1],
        rules: [{ type: "forbid", pattern: `${from}->${to}` }],
      },
    ],
  });
}

function grouped(from: string, targets: string[]): Finding {
  return Finding.stored({
    id: `violation:${from}->group`,
    kind: "rule-violation",
    severity: "violation",
    principle: "dependency-rule",
    summary: targets.join("; "),
    files: [from],
    dependencies: targets.map((to) => ({
      from,
      to,
      kind: "depends",
      lines: [1],
      rules: [{ type: "forbid", pattern: `${from}->${to}` }],
    })),
  });
}

function warning(file: string, principle = "reduce-risk"): Finding {
  return Finding.stored({
    id: `warning:${file}:${principle}`,
    kind: "crap",
    severity: "warning",
    principle,
    summary: `${file} is risky`,
    files: [file],
  });
}

function documentOf(name: string, findings: Finding[]): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    findings,
  };
}

const key = (from: string, to: string) => `${from}\u0000${to}\u0000depends`;

const baselineAcceptance = (accepted: ReadonlySet<string>) =>
  Baseline.stored(
    "",
    [...accepted].map((one) => {
      const [from = "", to = "", kind = ""] = one.split("\u0000");

      return { from, to, kind };
    }),
  ).acceptance();

const ALL_CURRENT = { valid: () => true, current: () => true };

function visibleOf(findings: Finding[], accepted: ReadonlySet<string>) {
  return SensorResult.of(documentOf("s", findings)).visible(
    ALL_CURRENT,
    baselineAcceptance(accepted),
  );
}

describe("SensorResult.visible", () => {
  it("keeps a warning and an unlisted violation and drops a listed one", () => {
    const listed = violation("a.py", "b.py");
    const unlisted = violation("c.py", "d.py");
    const risky = warning("a.py");
    const accepted = new Set([key("a.py", "b.py")]);

    expect(accepted.size).toBeGreaterThan(0);
    expect(visibleOf([listed, unlisted, risky], accepted)).toEqual([
      unlisted,
      risky,
    ]);
  });

  it("keeps only the unlisted imports of a grouped finding", () => {
    const accepted = new Set([key("a.py", "b.py")]);
    const [kept] = visibleOf([grouped("a.py", ["b.py", "c.py"])], accepted);

    expect(accepted.size).toBeGreaterThan(0);
    expect(kept?.dependencies?.map((edge) => edge.to)).toEqual(["c.py"]);
  });

  it("passes a warning through an acceptance that drops every finding", () => {
    const risky = warning("a.py");
    const result = SensorResult.of(
      documentOf("s", [risky, violation("c.py", "d.py")]),
    );

    expect(result.visible(ALL_CURRENT, { narrow: () => null })).toEqual([
      risky,
    ]);
  });

  it("leaves out a finding the split hides", () => {
    const judge = {
      valid: () => true,
      current: (_measured: unknown, module: string) => module !== "c.py",
    };
    const result = SensorResult.of(
      documentOf("s", [warning("a.py"), warning("c.py")]),
    );

    expect(result.visible(judge, baselineAcceptance(new Set()))).toEqual([
      warning("a.py"),
    ]);
    expect(result.split(judge).hidden).toEqual([warning("c.py")]);
  });
});

describe("ModuleStandings", () => {
  const measured = new Set(["a.py", "b.py", "c.py"]);
  const standings = (
    findings: Finding[],
    extra: Partial<ConstructorParameters<typeof ModuleStandings>[0]> = {},
  ) =>
    new ModuleStandings({
      modules: MODULES,
      documents: [documentOf("structure", findings)],
      measured,
      published: [],
      ...extra,
    }).byModule();

  it("is red for a violation, amber for a warning, green when measured and clean", () => {
    const result = standings([violation("a.py", "b.py"), warning("b.py")]);

    expect(result["a.py"]?.disc).toBe("red");
    expect(result["b.py"]?.disc).toBe("amber");
    expect(result["c.py"]).toEqual({ disc: "green", findings: [] });
  });

  it("leaves out a module that is unmeasured with no findings", () => {
    const result = standings([]);

    expect(Object.keys(result).length).toBeGreaterThan(0);
    expect(result["d.py"]).toBeUndefined();
  });

  it("is amber with only the warning when the violation is baselined", () => {
    const accepted = new Set([key("a.py", "b.py")]);
    const visible = visibleOf(
      [violation("a.py", "b.py"), warning("a.py")],
      accepted,
    );
    const result = standings(visible);

    expect(accepted.size).toBeGreaterThan(0);
    expect(result["a.py"]?.disc).toBe("amber");
    expect(result["a.py"]?.findings.map((note) => note.severity)).toEqual([
      "warning",
    ]);
  });

  it("is green when measured and absent when not, once a lone violation is baselined", () => {
    const accepted = new Set([key("a.py", "b.py"), key("d.py", "a.py")]);
    const visible = visibleOf(
      [violation("a.py", "b.py"), violation("d.py", "a.py")],
      accepted,
    );
    const result = standings(visible);

    expect(accepted.size).toBeGreaterThan(0);
    expect(result["a.py"]).toEqual({ disc: "green", findings: [] });
    expect(result["d.py"]).toBeUndefined();
  });

  it("gives no entry to a finding on an id outside the modules", () => {
    const result = standings([warning("elsewhere.py")]);

    expect(result["elsewhere.py"]).toBeUndefined();
    expect(Object.keys(result)).not.toContain("elsewhere.py");
    expect(MODULES.length).toBeGreaterThan(0);
  });

  it("lists violations before warnings, in document order across documents", () => {
    const result = new ModuleStandings({
      modules: MODULES,
      documents: [
        documentOf("lint", [warning("a.py", "first")]),
        documentOf("structure", [
          warning("a.py", "second"),
          violation("a.py", "b.py"),
        ]),
      ],
      measured,
      published: [],
    }).byModule();

    expect(result["a.py"]?.findings.map((note) => note.severity)).toEqual([
      "violation",
      "warning",
      "warning",
    ]);
    expect(result["a.py"]?.findings.map((note) => note.why).slice(1)).toEqual([
      "first",
      "second",
    ]);
  });

  it("names a warning by the published principle, else by its id", () => {
    const published: Principle[] = [{ id: "custom", name: "Custom name" }];
    const named = standings([warning("a.py", "custom")], { published });
    const unnamed = standings([warning("a.py", "custom")]);

    expect(named["a.py"]?.findings[0]?.why).toBe("Custom name");
    expect(unnamed["a.py"]?.findings[0]?.why).toBe("custom");
  });

  it("is empty with no documents and nothing measured", () => {
    expect(
      new ModuleStandings({
        modules: MODULES,
        documents: [],
        measured: new Set(),
        published: [],
      }).byModule(),
    ).toEqual({});
  });
});

describe("HealthDiscs.worst", () => {
  it("HealthDiscs.worst orders the four discs", () => {
    const cases: [HealthDisc[], HealthDisc][] = [
      [["green"], "green"],
      [["green", "grey"], "grey"],
      [["grey", "amber"], "amber"],
      [["amber", "red"], "red"],
      [["red", "green"], "red"],
      [["amber", "amber"], "amber"],
      [[], "green"],
    ];

    for (const [discs, expected] of cases) {
      expect(new HealthDiscs(discs).worst()).toBe(expected);
    }
  });
});

describe("FolderStandings", () => {
  it("FolderStandings rolls each folder up to its worst module", () => {
    const folders = new FolderStandings({
      modules: ["a/x.py", "a/y.py", "a/b/z.py", "c/w.py"],
      standings: {
        "a/x.py": { disc: "red", findings: [] },
        "a/y.py": { disc: "green", findings: [] },
        "a/b/z.py": { disc: "amber", findings: [] },
      },
    }).byFolder();

    expect(folders).toEqual({ a: "red", "a/b": "amber", c: "grey" });
    expect(Object.keys(folders)).not.toContain("");
  });

  it("publishes no folder for no modules", () => {
    const modules: string[] = [];

    expect(modules).toHaveLength(0);
    expect(new FolderStandings({ modules, standings: {} }).byFolder()).toEqual(
      {},
    );
  });
});
