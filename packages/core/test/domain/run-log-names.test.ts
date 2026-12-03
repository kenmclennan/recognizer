import { describe, expect, it } from "vitest";
import {
  RUN_LOG_KEEP,
  RunFileName,
  RunFileNames,
  RunId,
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
    expect(RunFileName.at(START, "scan").text).toBe(
      "20261102T093000120Z-scan.json",
    );
  });
});

describe("placedFileName", () => {
  it("uses the record's own millisecond when nothing collides", () => {
    expect(RunFileNames.of([]).placed(START, "scan").text).toBe(
      "20261102T093000120Z-scan.json",
    );
  });

  it("advances one millisecond per colliding name", () => {
    const one = new Set(["20261102T093000120Z-scan.json"]);
    const two = new Set([
      "20261102T093000120Z-scan.json",
      "20261102T093000121Z-scan.json",
    ]);

    expect(RunFileNames.of(one).placed(START, "scan").text).toBe(
      "20261102T093000121Z-scan.json",
    );
    expect(RunFileNames.of(two).placed(START, "scan").text).toBe(
      "20261102T093000122Z-scan.json",
    );
  });
});

describe("isRunFileName and RunId.isValid", () => {
  it("accept a scan name and id", () => {
    expect(RunFileName.of("20261102T093000120Z-scan.json").isRunFile()).toBe(
      true,
    );
    expect(RunId.isValid("20261102T093000120Z-scan")).toBe(true);
  });

  it("reject a path-like value", () => {
    expect(RunFileName.of("../20261102T093000120Z-scan.json").isRunFile()).toBe(
      false,
    );
    expect(RunId.isValid("../20261102T093000120Z-scan")).toBe(false);
  });

  it("accept setup as a file name but not as an id", () => {
    expect(RunFileName.of("20261102T093000120Z-setup.json").isRunFile()).toBe(
      true,
    );
    expect(RunId.isValid("20261102T093000120Z-setup")).toBe(false);
  });
});

describe("expiredFileNames", () => {
  it("returns none for exactly fifty names", () => {
    expect(RunFileNames.of(names(RUN_LOG_KEEP)).expired()).toEqual([]);
  });

  it("returns the oldest of fifty-one", () => {
    expect(RunFileNames.of(names(RUN_LOG_KEEP + 1)).expired()).toEqual(
      names(RUN_LOG_KEEP + 1).slice(0, 1),
    );
  });

  it("returns two oldest first for fifty-two, whatever the input order", () => {
    const all = names(RUN_LOG_KEEP + 2);

    expect(RunFileNames.of([...all].reverse()).expired()).toEqual(
      all.slice(0, 2),
    );
  });

  it("never returns or counts a name that is not a record", () => {
    expect(
      RunFileNames.of([...names(RUN_LOG_KEEP), "notes.txt"]).expired(),
    ).toEqual([]);
  });
});

describe("RunId.ofFileName", () => {
  it("drops the extension", () => {
    expect(RunId.ofFileName("20261102T093000120Z-scan.json")).toBe(
      "20261102T093000120Z-scan",
    );
  });
});
