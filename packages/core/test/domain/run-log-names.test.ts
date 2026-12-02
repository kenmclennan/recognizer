import { describe, expect, it } from "vitest";
import {
  expiredFileNames,
  isRunFileName,
  placedFileName,
  RUN_LOG_KEEP,
  RunId,
  runFileName,
} from "../../src/index.js";

const START = Date.parse("2026-11-02T09:30:00.120Z");

function names(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) =>
      `${new Date(Date.UTC(2026, 10, 2, 9, 0, index))
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(".", "")}-scan.json`,
  );
}

describe("runFileName", () => {
  it("stamps the epoch and kind", () => {
    expect(runFileName(START, "scan")).toBe("20261102T093000120Z-scan.json");
  });
});

describe("placedFileName", () => {
  it("uses the record's own millisecond when nothing collides", () => {
    expect(placedFileName(new Set(), START, "scan")).toBe(
      "20261102T093000120Z-scan.json",
    );
  });

  it("advances one millisecond per colliding name", () => {
    const one = new Set(["20261102T093000120Z-scan.json"]);
    const two = new Set([
      "20261102T093000120Z-scan.json",
      "20261102T093000121Z-scan.json",
    ]);

    expect(placedFileName(one, START, "scan")).toBe(
      "20261102T093000121Z-scan.json",
    );
    expect(placedFileName(two, START, "scan")).toBe(
      "20261102T093000122Z-scan.json",
    );
  });
});

describe("isRunFileName and RunId.isValid", () => {
  it("accept a scan name and id", () => {
    expect(isRunFileName("20261102T093000120Z-scan.json")).toBe(true);
    expect(RunId.isValid("20261102T093000120Z-scan")).toBe(true);
  });

  it("reject a path-like value", () => {
    expect(isRunFileName("../20261102T093000120Z-scan.json")).toBe(false);
    expect(RunId.isValid("../20261102T093000120Z-scan")).toBe(false);
  });

  it("accept setup as a file name but not as an id", () => {
    expect(isRunFileName("20261102T093000120Z-setup.json")).toBe(true);
    expect(RunId.isValid("20261102T093000120Z-setup")).toBe(false);
  });
});

describe("expiredFileNames", () => {
  it("returns none for exactly fifty names", () => {
    expect(expiredFileNames(names(RUN_LOG_KEEP))).toEqual([]);
  });

  it("returns the oldest of fifty-one", () => {
    expect(expiredFileNames(names(RUN_LOG_KEEP + 1))).toEqual(
      names(RUN_LOG_KEEP + 1).slice(0, 1),
    );
  });

  it("returns two oldest first for fifty-two, whatever the input order", () => {
    const all = names(RUN_LOG_KEEP + 2);

    expect(expiredFileNames([...all].reverse())).toEqual(all.slice(0, 2));
  });

  it("never returns or counts a name that is not a record", () => {
    expect(expiredFileNames([...names(RUN_LOG_KEEP), "notes.txt"])).toEqual([]);
  });
});

describe("RunId.ofFileName", () => {
  it("drops the extension", () => {
    expect(RunId.ofFileName("20261102T093000120Z-scan.json")).toBe(
      "20261102T093000120Z-scan",
    );
  });
});
