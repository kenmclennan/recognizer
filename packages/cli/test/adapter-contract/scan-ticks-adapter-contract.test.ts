import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  HeldScanTicksService,
  RememberedScanTicks,
  type StoredTicks,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { RememberedScanTicks as CoreRememberedScanTicks } from "../../../core/src/index.js";
import { FakeScanTicks } from "../../../core/test/fakes/fake-scan-ticks.js";
import { ScanTicksAdapter } from "../../src/adapters/filesystem/scan-ticks-adapter.js";
import { ioOver } from "../app-settings-subject.js";
import { realAppStateSubject } from "../app-state-subject.js";
import { scanTicksCases, TICKS } from "../scan-ticks-cases.js";

const ticks = (byFolder: Record<string, StoredTicks>) =>
  RememberedScanTicks.fromJson(byFolder) ?? RememberedScanTicks.empty();

scanTicksCases(
  "ScanTicks contract (fake)",
  () => {
    const fake = new FakeScanTicks();

    return {
      repository: fake,
      place: (text) => fake.place(text),
      text: () =>
        fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
      leftovers: () => [],
    };
  },
  (byFolder) =>
    CoreRememberedScanTicks.fromJson(byFolder) ??
    CoreRememberedScanTicks.empty(),
);

scanTicksCases(
  "ScanTicks contract (real adapter)",
  () =>
    realAppStateSubject("scan-ticks.json", (io) => new ScanTicksAdapter(io)),
  (byFolder) => ticks(byFolder),
);

describe("ScanTicks contract (real adapter) legacy analysis key", () => {
  const subjectHolding = (folders: Record<string, Record<string, unknown>>) => {
    const subject = realAppStateSubject(
      "scan-ticks.json",
      (io) => new ScanTicksAdapter(io),
    );

    subject.place(JSON.stringify(folders));

    return subject;
  };

  const readOf = (folders: Record<string, Record<string, unknown>>) => {
    const read = new HeldScanTicksService(
      subjectHolding(folders).repository,
    ).readScanTicks("/repo");

    expect(read.remembered).toBe(true);
    expect(Object.hasOwn(read, "analysis")).toBe(false);

    return read.ticked;
  };

  const entry = (over: Record<string, unknown>) => ({
    "/repo": { describe: false, only_view: false, ...over },
  });

  it("a stored analysis false reads the structure sensor unticked", () => {
    expect(
      readOf(entry({ analysis: false, ticked: ["structure", "crap"] })),
    ).toEqual(["crap"]);
  });

  it("a stored analysis true reads the structure sensor ticked", () => {
    expect(readOf(entry({ analysis: true, ticked: ["crap"] }))).toEqual([
      "structure",
      "crap",
    ]);
    expect(
      readOf(entry({ analysis: true, ticked: ["structure", "crap"] })),
    ).toEqual(["structure", "crap"]);
  });

  it("a stored null analysis reads as true", () => {
    expect(readOf(entry({ analysis: null, ticked: ["crap"] }))).toEqual([
      "structure",
      "crap",
    ]);
  });

  it("a stored record with no analysis key reads ticked as stored", () => {
    expect(readOf(entry({ ticked: ["structure", "crap"] }))).toEqual([
      "structure",
      "crap",
    ]);
  });

  it("sensors false still reads nothing ticked", () => {
    for (const analysis of [true, false]) {
      expect(
        readOf(
          entry({ analysis, ticked: ["structure", "crap"], sensors: false }),
        ),
      ).toEqual([]);
    }
  });

  it("a non-boolean analysis fails the read of every folder", () => {
    const valid = { describe: false, only_view: false, ticked: ["crap"] };
    const alone = subjectHolding({ "/a": valid });
    const spoiled = subjectHolding({
      "/a": valid,
      "/repo": { ...valid, analysis: "yes" },
    });

    expect(
      new HeldScanTicksService(alone.repository).readScanTicks("/a").remembered,
    ).toBe(true);
    expect(() =>
      new HeldScanTicksService(spoiled.repository).readScanTicks("/a"),
    ).toThrow("in the wrong form");
  });

  it("a stored analysis applies to its own folder only and a write elsewhere drops the key", () => {
    const subject = subjectHolding({
      "/a": {
        describe: false,
        only_view: false,
        analysis: false,
        ticked: ["structure", "crap"],
      },
      "/b": {
        describe: false,
        only_view: false,
        analysis: true,
        ticked: ["crap"],
      },
    });
    const tickedOf = (folder: string) =>
      new HeldScanTicksService(subject.repository).readScanTicks(folder).ticked;

    expect(tickedOf("/a")).toEqual(["crap"]);
    expect(tickedOf("/b")).toEqual(["structure", "crap"]);

    new HeldScanTicksService(subject.repository).writeScanTicks("/c", {
      describe: false,
      ticked: ["a"],
      onlyView: false,
    });

    expect(tickedOf("/a")).toEqual(["crap"]);
    expect(tickedOf("/b")).toEqual(["structure", "crap"]);
    expect(tickedOf("/c")).toEqual(["a"]);
    expect(subject.text()).not.toContain('"analysis"');
  });
});

describe("ScanTicks contract (real adapter) file", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realAppStateSubject(
      "scan-ticks.json",
      (io) => new ScanTicksAdapter(io),
    );

    expect(existsSync(subject.folder)).toBe(false);

    subject.repository.store(ticks({ "/repo": TICKS }));

    expect(
      JSON.parse(readFileSync(join(subject.folder, "scan-ticks.json"), "utf8")),
    ).toEqual({ "/repo": TICKS });
  });

  it("the file is scan-ticks.json in the app config folder", () => {
    const subject = realAppStateSubject(
      "scan-ticks.json",
      (io) => new ScanTicksAdapter(io),
    );

    subject.repository.store(ticks({ "/repo": TICKS }));

    expect(readFileSync(join(subject.folder, "scan-ticks.json"), "utf8")).toBe(
      `${JSON.stringify({ "/repo": TICKS }, null, 2)}\n`,
    );
  });

  it("the file is under HOME's Application Support folder when no override is set", () => {
    const written: string[] = [];
    const io = {
      ...ioOver(undefined, "/home/someone"),
      exists: () => false,
      writeFile: (path: string) => {
        written.push(path);
      },
      rename: (_from: string, to: string) => {
        written.push(to);
      },
      pid: () => 1,
    };

    new ScanTicksAdapter(io).store(RememberedScanTicks.empty());

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/scan-ticks.json",
    );
  });
});
