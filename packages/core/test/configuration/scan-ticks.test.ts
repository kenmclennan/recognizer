import { describe, expect, it } from "vitest";
import { readScanTicks, writeScanTicks } from "../../src/index.js";
import { FakeScanTicks } from "../fakes/fake-scan-ticks.js";

const NONE = {
  describe: false,
  analysis: true,
  ticked: [],
  onlyView: false,
  remembered: false,
  suites: {},
  folds: [],
};

const write = (over: Record<string, unknown> = {}) => ({
  describe: true,
  analysis: true,
  ticked: ["a"],
  onlyView: false,
  suites: {},
  folds: [],
  ...over,
});

describe("scan ticks", () => {
  it("a folder with no entry ticks nothing", () => {
    const fake = FakeScanTicks.holding({
      "/elsewhere": { describe: true, ticked: ["a"] },
    });

    expect(readScanTicks(fake, "/repo")).toEqual(NONE);
  });

  it("an old entry with sensors off reads no sensors ticked", () => {
    const fake = FakeScanTicks.holding({
      "/repo": {
        describe: true,
        ticked: ["a"],
        sensors: false,
        measure: true,
        overlays: ["m"],
      },
    });

    expect(readScanTicks(fake, "/repo")).toEqual({
      describe: true,
      analysis: true,
      ticked: [],
      onlyView: false,
      remembered: true,
      suites: {},
      folds: [],
    });
  });

  it("an old entry with sensors on keeps its ticked names", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: ["a"], sensors: true },
    });

    expect(readScanTicks(fake, "/repo").ticked).toEqual(["a"]);
  });

  it("an entry without analysis reads true", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: false, ticked: [] },
    });

    expect(readScanTicks(fake, "/repo").analysis).toBe(true);
  });

  it("analysis false round trips", () => {
    const fake = new FakeScanTicks();

    writeScanTicks(fake, "/repo", write({ analysis: false }));

    expect(readScanTicks(fake, "/repo").analysis).toBe(false);
  });

  it("a written entry is read back for that folder only", () => {
    const fake = new FakeScanTicks();

    writeScanTicks(fake, "/repo", write());

    expect(readScanTicks(fake, "/repo")).toEqual({
      describe: true,
      analysis: true,
      ticked: ["a"],
      onlyView: false,
      remembered: true,
      suites: {},
      folds: [],
    });
    expect(readScanTicks(fake, "/other")).toEqual(NONE);
  });

  it("an old entry without onlyView reads false and a written one reads back", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: [] },
    });

    expect(readScanTicks(fake, "/repo").onlyView).toBe(false);

    writeScanTicks(fake, "/repo", write({ onlyView: true }));

    expect(readScanTicks(fake, "/repo").onlyView).toBe(true);
  });

  it("write never stores the retired fields", () => {
    const fake = FakeScanTicks.holding({
      "/repo": {
        describe: true,
        ticked: ["a"],
        sensors: false,
        measure: true,
        overlays: ["m"],
      },
    });

    writeScanTicks(fake, "/repo", write());

    const held = fake.value as Record<string, Record<string, unknown>>;

    expect(Object.keys(held["/repo"])).toEqual([
      "describe",
      "analysis",
      "ticked",
      "only_view",
      "suites",
      "folds",
    ]);
  });

  it("writing a folder keeps the entries of other folders", () => {
    const fake = FakeScanTicks.holding({
      "/other": { describe: true, ticked: ["b"] },
    });

    writeScanTicks(fake, "/repo", write());

    expect(readScanTicks(fake, "/other").ticked).toEqual(["b"]);
    expect(readScanTicks(fake, "/repo").ticked).toEqual(["a"]);
    expect(Object.keys(fake.value as object)).toEqual(["/other", "/repo"]);
  });

  it("writing a folder does not revive another folder's ticks", () => {
    const fake = FakeScanTicks.holding({
      "/other": {
        describe: true,
        ticked: ["b"],
        sensors: false,
        measure: true,
        overlays: ["m"],
      },
    });

    const before = readScanTicks(fake, "/other");

    expect(before.ticked).toEqual([]);

    writeScanTicks(fake, "/repo", write());

    expect(readScanTicks(fake, "/other")).toEqual(before);
    expect((fake.value as Record<string, unknown>)["/other"]).toEqual({
      describe: true,
      analysis: true,
      ticked: [],
      only_view: false,
      suites: {},
      folds: [],
    });
  });

  it("writing a folder keeps other entries with sensors on, null or absent", () => {
    const fake = FakeScanTicks.holding({
      "/off": { describe: true, ticked: ["x"], sensors: false },
      "/on": { describe: true, ticked: ["y"], sensors: true },
      "/none": { describe: true, ticked: ["z"] },
      "/null": { describe: true, ticked: ["w"], sensors: null },
    });

    writeScanTicks(fake, "/repo", write());

    expect(readScanTicks(fake, "/off").ticked).toEqual([]);
    expect(readScanTicks(fake, "/on").ticked).toEqual(["y"]);
    expect(readScanTicks(fake, "/none").ticked).toEqual(["z"]);
    expect(readScanTicks(fake, "/null").ticked).toEqual(["w"]);
  });

  it("rewriting the folder whose own entry had sensors off stores what was written", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: ["old"], sensors: false },
    });

    writeScanTicks(fake, "/repo", write({ ticked: ["a"] }));

    expect(readScanTicks(fake, "/repo").ticked).toEqual(["a"]);
  });

  it("writing another folder keeps the first", () => {
    const fake = new FakeScanTicks();

    writeScanTicks(fake, "/one", write({ ticked: ["x"] }));
    writeScanTicks(fake, "/two", write({ ticked: ["y"] }));

    expect(readScanTicks(fake, "/one").ticked).toEqual(["x"]);
    expect(readScanTicks(fake, "/two").ticked).toEqual(["y"]);
  });

  it("a malformed file reads empty and is replaced on write", () => {
    const fake = new FakeScanTicks();

    fake.place("not json");

    expect(readScanTicks(fake, "/repo")).toEqual(NONE);

    writeScanTicks(fake, "/repo", write());

    expect(readScanTicks(fake, "/repo").remembered).toBe(true);
  });

  it("suite ticks and folds round trip and survive a second write of the same entry", () => {
    const fake = new FakeScanTicks();
    const entry = write({
      suites: { unit: { ticked: ["a"], known: ["a", "b"] } },
      folds: ["f"],
    });

    writeScanTicks(fake, "/repo", entry);
    writeScanTicks(fake, "/repo", entry);

    expect(readScanTicks(fake, "/repo")).toMatchObject({
      suites: { unit: { ticked: ["a"], known: ["a", "b"] } },
      folds: ["f"],
    });
  });

  it("an old file without suites or folds reads both empty", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: ["a"] },
    });

    expect(readScanTicks(fake, "/repo")).toMatchObject({
      suites: {},
      folds: [],
    });
  });

  it("absent analysis suites and folds default on write", () => {
    const fake = new FakeScanTicks();

    writeScanTicks(fake, "/repo", {
      describe: true,
      analysis: null,
      ticked: [],
      onlyView: false,
    });

    expect((fake.value as Record<string, unknown>)["/repo"]).toEqual({
      describe: true,
      analysis: true,
      ticked: [],
      only_view: false,
      suites: {},
      folds: [],
    });
  });

  it("one invalid entry makes both folders read as empty and a valid file reads both remembered", () => {
    const broken = FakeScanTicks.holding({
      "/a": { describe: true, ticked: [] },
      "/b": { ticked: [] },
    });

    expect(readScanTicks(broken, "/a")).toEqual(NONE);
    expect(readScanTicks(broken, "/b")).toEqual(NONE);

    const valid = FakeScanTicks.holding({
      "/a": { describe: true, ticked: [] },
      "/b": { describe: false, ticked: [] },
    });

    expect(readScanTicks(valid, "/a").remembered).toBe(true);
    expect(readScanTicks(valid, "/b").remembered).toBe(true);
  });
});
