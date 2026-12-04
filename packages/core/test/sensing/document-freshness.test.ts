import { describe, expect, it } from "vitest";
import { Staleness } from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

const SCAN = repositoryOf({ "a.py": "ha", "b.py": "hb", "c.py": "hc" }, [
  "a.py",
  "b.py",
  "c.py",
]);

describe("Staleness.of", () => {
  it("lists every scanned file the document measured at its current hash", () => {
    const measured = { inputs: { "a.py": "ha", "b.py": "old" }, tests: "t1" };

    expect(new Staleness(SCAN, "t1").of(measured)).toEqual({
      valid: true,
      current: ["a.py"],
      recorded: ["a.py", "b.py"],
      outOfDate: ["b.py"],
      stale: true,
    });
  });

  it("is invalid, lists no file current and every scanned file out of date when the document has no inputs", () => {
    expect(new Staleness(SCAN, "t1").of({})).toEqual({
      valid: false,
      current: [],
      recorded: [],
      outOfDate: ["a.py", "b.py", "c.py"],
      stale: true,
    });
  });

  it("is invalid when the tests digest differs from the one asked about", () => {
    const measured = { inputs: { "a.py": "ha" }, tests: "other" };

    expect(new Staleness(SCAN, "t1").of(measured)).toMatchObject({
      valid: false,
      current: [],
    });
  });

  it("calls a document with no tests digest valid against any digest", () => {
    const measured = { inputs: { "a.py": "ha" } };

    expect(new Staleness(SCAN, null).of(measured)).toMatchObject({
      valid: true,
      current: ["a.py"],
    });
  });

  it("stale is false when the document is valid and nothing is out of date", () => {
    const measured = { inputs: { "a.py": "ha", "b.py": "hb" }, tests: "t1" };

    expect(new Staleness(SCAN, "t1").of(measured)).toMatchObject({
      valid: true,
      outOfDate: [],
      stale: false,
    });
  });

  it("stale is true when valid and one file is out of date", () => {
    const measured = { inputs: { "a.py": "ha", "b.py": "old" }, tests: "t1" };

    expect(new Staleness(SCAN, "t1").of(measured)).toMatchObject({
      valid: true,
      outOfDate: ["b.py"],
      stale: true,
    });
  });

  it("stale is true when invalid with no inputs to scope it", () => {
    expect(new Staleness(SCAN, "t1").of({})).toMatchObject({
      valid: false,
      outOfDate: ["a.py", "b.py", "c.py"],
      stale: true,
    });
  });
});
