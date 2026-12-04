import {
  Dependency,
  File,
  LanguageBehaviour,
  type LanguageRule,
  Member,
  PluginName,
  PolicyCheck,
  Repository,
  Warning,
} from "@recognizer/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  breaching,
  FORBID,
} from "../../../core/test/analysis/analysis-world.js";
import {
  BEHAVIOUR,
  FIXTURE_LANGUAGES,
} from "../../../core/test/fakes/fixture-languages.js";
import { repositoryOf } from "../../../core/test/fakes/repository-of.js";
import { StructureSensing } from "../../src/domain/measurement/structure/structure-sensing.value-object.js";
import { DEFAULT_STRUCTURE_SETTINGS } from "../../src/domain/measurement/structure/structure-settings.value-object.js";

function spied() {
  const violations = vi.spyOn(PolicyCheck.prototype, "violations");
  const cycleWarnings = vi.spyOn(PolicyCheck.prototype, "cycleWarnings");

  return {
    counts: () => ({
      violations: violations.mock.calls.length,
      cycleWarnings: cycleWarnings.mock.calls.length,
    }),
  };
}

const CONTEXT = {
  sensor: PluginName.of("structure"),
  commit: "",
  modified: false,
};

describe("senseStructure", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls the entity methods", () => {
    const repository = breaching();
    const calls = spied();

    new StructureSensing(
      repository,
      [FORBID],
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(calls.counts()).toEqual({ violations: 1, cycleWarnings: 1 });
  });

  it("asks for no cycle warnings when the setting is off", () => {
    const repository = breaching();
    const calls = spied();

    new StructureSensing(
      repository,
      [FORBID],
      {
        ...DEFAULT_STRUCTURE_SETTINGS,
        warnings: { ...DEFAULT_STRUCTURE_SETTINGS.warnings, cycle: false },
      },
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(calls.counts()).toEqual({ violations: 1, cycleWarnings: 0 });
  });

  it("writes each warning kind as the finding it wrote before", () => {
    const base = repositoryOf(
      {
        "cyc_a.py": "h",
        "cyc_b.py": "h",
        "lib.py": "h",
        "user.py": "h",
        "orphan.py": "h",
      },
      [],
    );
    const edge = (from: string, to: string, names?: string[]) =>
      new Dependency({
        from,
        to,
        toLibrary: false,
        language: "python",
        kind: "depends",
        line: 2,
        ...(names === undefined ? {} : { names }),
      });
    const repository = Repository.of({
      ...base,
      files: base.files.map((file) =>
        file.path === "lib.py"
          ? new File({
              ...file,
              members: [
                new Member({
                  name: "_hidden",
                  exported: false,
                  kind: "function",
                  line: 1,
                  endLine: 3,
                }),
                new Member({
                  name: "long",
                  exported: true,
                  kind: "function",
                  line: 5,
                  endLine: 205,
                  bodyLine: 6,
                }),
              ],
            })
          : file,
      ),
      dependencies: [
        edge("cyc_a.py", "cyc_b.py"),
        edge("cyc_b.py", "cyc_a.py"),
        edge("user.py", "lib.py", ["_hidden"]),
      ],
    });

    const { document } = new StructureSensing(
      repository,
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

    expect(document.findings.map((one) => one.id)).toEqual([
      "cycle:cyc_a.py,cyc_b.py",
      "orphan:orphan.py",
      "orphan:user.py",
      "unused_exports:lib.py",
      "private_imports:user.py",
      "long_function:lib.py::long",
    ]);
    expect(document.findings.every((one) => one.severity === "warning")).toBe(
      true,
    );
  });

  it("drops a second warning with the same id", () => {
    const repository = repositoryOf({ "a.py": "h" }, []);
    const warning = (summary: string) =>
      new Warning({
        kind: "cycle",
        id: "cycle:a.py",
        principle: "levelization",
        summary,
        files: ["a.py"],
      });

    vi.spyOn(PolicyCheck.prototype, "cycleWarnings").mockReturnValue([
      warning("first"),
      warning("second"),
    ]);

    const { document } = new StructureSensing(
      repository,
      null,
      DEFAULT_STRUCTURE_SETTINGS,
      BEHAVIOUR,
    ).sense(CONTEXT);
    const kept = document.findings.filter((one) => one.id === "cycle:a.py");

    expect(kept.map((one) => one.summary)).toEqual(["first"]);
  });
});

describe("senseStructure unknown files", () => {
  const settings = DEFAULT_STRUCTURE_SETTINGS;
  const swiftScan = () =>
    repositoryOf({ "a/x.swift": "h1", "b/y.swift": "h2" }, [], "swift");

  it("records the files of an unpublished language", () => {
    const { document } = new StructureSensing(
      swiftScan(),
      null,
      settings,
      BEHAVIOUR,
    ).sense(CONTEXT);

    expect(document.unknownFiles).toEqual({
      languages: ["swift"],
      files: ["a/x.swift", "b/y.swift"],
    });
  });

  it("records nothing when every language is published", () => {
    const published = new LanguageBehaviour([
      ...FIXTURE_LANGUAGES,
      { ...(FIXTURE_LANGUAGES[0] as LanguageRule), name: "swift" },
    ]);
    const { document } = new StructureSensing(
      swiftScan(),
      null,
      settings,
      published,
    ).sense(CONTEXT);

    expect(document).not.toHaveProperty("unknownFiles");
  });

  it("findings are equal with and without the unknown marker", () => {
    const published = new LanguageBehaviour([
      ...FIXTURE_LANGUAGES,
      { ...(FIXTURE_LANGUAGES[0] as LanguageRule), name: "swift" },
    ]);
    const without = new StructureSensing(
      swiftScan(),
      null,
      settings,
      BEHAVIOUR,
    ).sense(CONTEXT).document;
    const withRule = new StructureSensing(
      swiftScan(),
      null,
      settings,
      published,
    ).sense(CONTEXT).document;

    expect(without.unknownFiles).toBeDefined();
    expect(without.findings.map((one) => one.id)).toEqual(
      withRule.findings.map((one) => one.id),
    );
    expect(without.inputs).toEqual(withRule.inputs);
  });
});
