import { describe, expect, it } from "vitest";
import {
  Dependency,
  IgnoreRule,
  MeasuredFiles,
  PolicyCheck,
  Repository,
  Staleness,
  TestsDigest,
} from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

const HASHES = { "a.py": "ha", "b.py": "hb", "c.py": "hc" };
const FILES = ["a.py", "b.py", "c.py"];
const ALL = { inputs: { "a.py": "ha", "b.py": "hb", "c.py": "hc" } };
const IGNORE_B = [new IgnoreRule({ glob: "b.py" })];

function edge(from: string, to: string): Dependency {
  return new Dependency({
    from,
    to,
    toLibrary: false,
    language: "python",
    kind: "depends",
    line: 1,
  });
}

describe("MeasuredFiles.of", () => {
  const scan = repositoryOf(HASHES, FILES);

  it("returns an unnarrowed sensor's current list exactly, in order", () => {
    const freshness = new Staleness(scan, TestsDigest.NONE).of({
      inputs: { "c.py": "hc", "a.py": "ha", "b.py": "old" },
    });

    expect(freshness.current).toEqual(["a.py", "c.py"]);
    expect(new MeasuredFiles(scan, IGNORE_B).of(freshness, false)).toEqual([
      "a.py",
      "c.py",
    ]);
  });

  it("narrows a sensor narrowed by policy to the modules the policy keeps", () => {
    const freshness = new Staleness(scan, TestsDigest.NONE).of(ALL);
    const covered = new PolicyCheck(scan, IGNORE_B).keptGraph().ids;

    expect(covered.size).toBeGreaterThan(0);
    expect(covered.size).toBeLessThan(freshness.current.length);
    expect(new MeasuredFiles(scan, IGNORE_B).of(freshness, true)).toEqual([
      "a.py",
      "c.py",
    ]);
  });

  it("returns all current files for a sensor narrowed by policy when there is no policy", () => {
    const freshness = new Staleness(scan, TestsDigest.NONE).of(ALL);

    expect(new MeasuredFiles(scan, null).of(freshness, true)).toEqual(FILES);
  });

  it("returns nothing for a document with no inputs", () => {
    const freshness = new Staleness(scan, TestsDigest.NONE).of({});

    expect(freshness.valid).toBe(false);
    expect(new MeasuredFiles(scan, null).of(freshness, true)).toEqual([]);
    expect(new MeasuredFiles(scan, null).of(freshness, false)).toEqual([]);
  });

  it("returns only the current file of a mixed document", () => {
    const freshness = new Staleness(scan, TestsDigest.NONE).of({
      inputs: { "a.py": "ha", "b.py": "old", "gone.py": "hg" },
    });

    expect(new MeasuredFiles(scan, null).of(freshness, false)).toEqual([
      "a.py",
    ]);
    expect(new MeasuredFiles(scan, null).of(freshness, true)).toEqual(["a.py"]);
  });

  it("never returns an edge target that is not a scanned file", () => {
    const base = repositoryOf(HASHES, FILES);
    const linked = Repository.of({
      files: base.files,
      dependencies: [edge("a.py", "ghost.py")],
    });
    const freshness = new Staleness(base, TestsDigest.NONE).of(ALL);

    expect(new PolicyCheck(linked, null).keptGraph().ids.has("ghost.py")).toBe(
      true,
    );
    expect(new MeasuredFiles(linked, null).of(freshness, true)).toEqual(FILES);
  });
});
