import { describe, expect, it } from "vitest";
import {
  type Extraction,
  type ExtractionDecision,
  ExtractionRule,
} from "../src/index.js";

function cachedWith(changes: {
  commit?: string | null;
  modified?: boolean | null;
  version?: string;
}): Extraction {
  return {
    language: "python",
    scanner: { name: "scan", version: changes.version ?? "1.0.0" },
    commit: changes.commit === undefined ? "abc" : changes.commit,
    modified: changes.modified === undefined ? false : changes.modified,
    selection: {
      extensions: [],
      skipDirectoryNames: [],
      skipDirectoryPrefixes: [],
      skipDirectorySuffixes: [],
      skipDirectoriesContaining: [],
      skipFileGlobs: [],
    },
    files: [],
  } as Extraction;
}

interface Case {
  force?: boolean;
  commit?: string | null;
  dirty?: boolean;
  languages?: { language: string; cached: Extraction | null }[];
  installed?: [string, string | null][];
}

function decide(changes: Case = {}): ExtractionDecision {
  const rule = ruleOf(changes);

  return rule.precheck() ?? rule.conclude(installedOf(changes));
}

function ruleOf(changes: Case): ExtractionRule {
  return ExtractionRule.of({
    force: changes.force ?? false,
    commit: changes.commit === undefined ? "abc" : changes.commit,
    dirty: changes.dirty ?? false,
    languages: changes.languages ?? [
      { language: "python", cached: cachedWith({}) },
    ],
  });
}

function installedOf(changes: Case): Map<string, string | null> {
  return new Map(changes.installed ?? [["python", "1.0.0"]]);
}

describe("ExtractionRule", () => {
  it("skips extraction when every condition holds, naming the commit", () => {
    expect(decide()).toEqual({ run: false, commit: "abc" });
  });

  it("runs when forced", () => {
    expect(decide({ force: true })).toEqual({ run: true, reason: "forced" });
  });

  it("runs when there is no commit", () => {
    expect(decide({ commit: null })).toEqual({
      run: true,
      reason: "no-commit",
    });
  });

  it("runs when a detected language has no cached scan", () => {
    expect(
      decide({
        languages: [
          { language: "python", cached: cachedWith({}) },
          { language: "rust", cached: null },
        ],
        installed: [
          ["python", "1.0.0"],
          ["rust", "1.0.0"],
        ],
      }),
    ).toEqual({ run: true, reason: "no-scan:rust" });
  });

  it("runs when the cached commit differs", () => {
    expect(
      decide({
        languages: [
          { language: "python", cached: cachedWith({ commit: "old" }) },
        ],
      }),
    ).toEqual({ run: true, reason: "commit-changed" });
  });

  it("runs when the cached scan was taken on a dirty tree", () => {
    expect(
      decide({
        languages: [
          { language: "python", cached: cachedWith({ modified: true }) },
        ],
      }),
    ).toEqual({ run: true, reason: "dirty" });
  });

  it("runs when the tree is dirty now", () => {
    expect(decide({ dirty: true })).toEqual({ run: true, reason: "dirty" });
  });

  it("runs when the scanner version differs", () => {
    expect(decide({ installed: [["python", "2.0.0"]] })).toEqual({
      run: true,
      reason: "scanner-version:python",
    });
  });

  it("runs when the installed version is unavailable", () => {
    expect(decide({ installed: [["python", null]] })).toEqual({
      run: true,
      reason: "scanner-unavailable:python",
    });
  });

  it("names the language whose version differs when another is current", () => {
    expect(
      decide({
        languages: [
          { language: "python", cached: cachedWith({}) },
          { language: "rust", cached: cachedWith({}) },
        ],
        installed: [
          ["python", "1.0.0"],
          ["rust", "9.9.9"],
        ],
      }),
    ).toEqual({ run: true, reason: "scanner-version:rust" });
  });

  it("runs when no language is detected", () => {
    expect(decide({ languages: [] })).toEqual({
      run: true,
      reason: "no-languages",
    });
  });

  it("precheck is null for a fully current state", () => {
    expect(ruleOf({}).precheck()).toBeNull();
  });

  it("precheck decides each early reason without any installed version", () => {
    expect(ruleOf({ force: true }).precheck()).toEqual({
      run: true,
      reason: "forced",
    });
    expect(ruleOf({ commit: null }).precheck()).toEqual({
      run: true,
      reason: "no-commit",
    });
    expect(ruleOf({ dirty: true }).precheck()).toEqual({
      run: true,
      reason: "dirty",
    });
  });

  it("conclude treats a language absent from the installed map like null", () => {
    expect(ruleOf({}).conclude(new Map())).toEqual({
      run: true,
      reason: "scanner-unavailable:python",
    });
  });

  it("counts an unrecorded modified flag as dirty", () => {
    expect(decide({})).toEqual({ run: false, commit: "abc" });
    expect(
      decide({
        languages: [
          { language: "python", cached: cachedWith({ modified: null }) },
        ],
      }),
    ).toEqual({ run: true, reason: "dirty" });
  });
});
