import { describe, expect, it } from "vitest";
import {
  DocumentCommit,
  type MissedInput,
  MissedModulesSearch,
  type MissedSensor,
} from "../../src/index.js";

const SCOPE = ["a.py", "b.py", "c.py"];
const C1 = DocumentCommit.of("c1");

function inputOf(over: Partial<MissedInput> = {}): MissedInput {
  return {
    scope: SCOPE,
    scanned: new Set(SCOPE),
    gaps: { mutation: [] },
    never: [],
    changed: [],
    scan: { commit: C1, modified: false, languageOf: new Map() },
    sensors: [],
    ...over,
  };
}

const LANGUAGES = new Map([
  ["a.swift", "swift"],
  ["b.kt", "kotlin"],
  ["c.py", "python"],
]);

function unknownOf(
  files: { languages: string[]; files: string[] },
  over: { commit?: string; modified?: boolean } = {},
): MissedSensor {
  return {
    name: "structure",
    unknown: {
      commit: DocumentCommit.of(over.commit ?? "c1"),
      modified: over.modified ?? false,
      ...files,
    },
  };
}

describe("missed modules", () => {
  it("names excluded files in scope, scanned and not in the gap", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.py", "b.py", "c.py", "d.py"],
        scanned: new Set(["a.py", "b.py", "c.py"]),
        gaps: { mutation: ["b.py"] },
        sensors: [
          { name: "mutation", excluded: ["a.py", "b.py", "d.py", "x.py"] },
        ],
      }),
    ).found();

    expect(named).toEqual([
      { sensor: "mutation", reason: "excluded", modules: ["a.py"] },
    ]);
  });

  it("names exactly the one file left of three listed", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.py", "b.py"],
        gaps: { mutation: ["b.py"] },
        sensors: [{ name: "mutation", excluded: ["a.py", "b.py", "c.py"] }],
      }),
    ).found();

    expect(named).toEqual([
      { sensor: "mutation", reason: "excluded", modules: ["a.py"] },
    ]);
  });

  it("names every listed file when none is dropped", () => {
    const named = new MissedModulesSearch(
      inputOf({ sensors: [{ name: "mutation", excluded: SCOPE }] }),
    ).found();

    expect(named[0]?.modules).toEqual(SCOPE);
  });

  it("names nothing when every listed file is dropped", () => {
    const named = new MissedModulesSearch(
      inputOf({
        gaps: { mutation: SCOPE },
        sensors: [{ name: "mutation", excluded: SCOPE }],
      }),
    ).found();

    expect(named).toEqual([]);
  });

  it("names modules in scope order", () => {
    const named = new MissedModulesSearch(
      inputOf({ sensors: [{ name: "mutation", excluded: ["c.py", "a.py"] }] }),
    ).found();

    expect(named[0]?.modules).toEqual(["a.py", "c.py"]);
  });

  it("names nothing for a sensor that never ran", () => {
    const named = new MissedModulesSearch(
      inputOf({
        never: ["mutation"],
        sensors: [{ name: "mutation", excluded: ["a.py"] }],
      }),
    ).found();

    expect(named).toEqual([]);
  });

  it("names unowned files after excluded ones", () => {
    const named = new MissedModulesSearch(
      inputOf({
        sensors: [{ name: "mutation", excluded: ["a.py"], unowned: ["a.py"] }],
      }),
    ).found();

    expect(named).toEqual([
      { sensor: "mutation", reason: "excluded", modules: ["a.py"] },
      { sensor: "mutation", reason: "unowned", modules: ["a.py"] },
    ]);
  });

  it("names nothing for a sensor with no document", () => {
    expect(
      new MissedModulesSearch(
        inputOf({ sensors: [{ name: "mutation" }] }),
      ).found(),
    ).toEqual([]);
  });

  it("names unknown files narrowed to their languages", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.swift", "b.kt", "c.py"],
        scanned: new Set(["a.swift", "c.py"]),
        scan: { commit: C1, modified: false, languageOf: LANGUAGES },
        sensors: [
          unknownOf({
            languages: ["swift", "kotlin", "python"],
            files: ["a.swift", "b.kt", "c.py"],
          }),
          { name: "mutation", excluded: ["c.py"] },
        ],
      }),
    ).found();

    expect(named).toEqual([
      {
        sensor: "structure",
        reason: "unknown",
        modules: ["a.swift", "c.py"],
        languages: ["swift", "python"],
      },
      { sensor: "mutation", reason: "excluded", modules: ["c.py"] },
    ]);
  });

  it("drops unknown files that changed", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.swift"],
        scanned: new Set(["a.swift"]),
        changed: ["a.swift"],
        scan: { commit: C1, modified: false, languageOf: LANGUAGES },
        sensors: [unknownOf({ languages: ["swift"], files: ["a.swift"] })],
      }),
    ).found();

    expect(named).toEqual([]);
  });

  it("still names an unchanged unknown file while another module changed", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.swift", "c.py"],
        scanned: new Set(["a.swift", "c.py"]),
        changed: ["c.py"],
        scan: { commit: C1, modified: false, languageOf: LANGUAGES },
        sensors: [unknownOf({ languages: ["swift"], files: ["a.swift"] })],
      }),
    ).found();

    expect(named).toEqual([
      {
        sensor: "structure",
        reason: "unknown",
        modules: ["a.swift"],
        languages: ["swift"],
      },
    ]);
  });

  it("names nothing unknown on a commit mismatch", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.swift"],
        scanned: new Set(["a.swift"]),
        scan: { commit: C1, modified: false, languageOf: LANGUAGES },
        sensors: [
          unknownOf(
            { languages: ["swift"], files: ["a.swift"] },
            { commit: "other" },
          ),
        ],
      }),
    ).found();

    expect(named).toEqual([]);
  });

  it("names nothing unknown without an unknownFiles key", () => {
    const named = new MissedModulesSearch(
      inputOf({
        scope: ["a.swift"],
        scanned: new Set(["a.swift"]),
        scan: { commit: C1, modified: false, languageOf: LANGUAGES },
        sensors: [{ name: "structure" }],
      }),
    ).found();

    expect(named).toEqual([]);
  });
});
