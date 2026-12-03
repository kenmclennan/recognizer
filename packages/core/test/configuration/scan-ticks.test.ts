import { describe, expect, it } from "vitest";
import {
  ReadScanTicksUseCase,
  WriteScanTicksUseCase,
} from "../../src/index.js";
import { FakeScanTicks } from "../fakes/fake-scan-ticks.js";

const NONE = {
  describe: false,
  ticked: [],
  onlyView: false,
  remembered: false,
  suites: {},
  folds: [],
};

const write = (over: Record<string, unknown> = {}) => ({
  describe: true,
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

    expect(new ReadScanTicksUseCase(fake).execute("/repo")).toEqual(NONE);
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

    expect(new ReadScanTicksUseCase(fake).execute("/repo")).toEqual({
      describe: true,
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

    expect(new ReadScanTicksUseCase(fake).execute("/repo").ticked).toEqual([
      "a",
    ]);
  });

  it("a written entry is read back for that folder only", () => {
    const fake = new FakeScanTicks();

    new WriteScanTicksUseCase(fake).execute("/repo", write());

    expect(new ReadScanTicksUseCase(fake).execute("/repo")).toEqual({
      describe: true,
      ticked: ["a"],
      onlyView: false,
      remembered: true,
      suites: {},
      folds: [],
    });
    expect(new ReadScanTicksUseCase(fake).execute("/other")).toEqual(NONE);
  });

  it("an old entry without onlyView reads false and a written one reads back", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: [] },
    });

    expect(new ReadScanTicksUseCase(fake).execute("/repo").onlyView).toBe(
      false,
    );

    new WriteScanTicksUseCase(fake).execute("/repo", write({ onlyView: true }));

    expect(new ReadScanTicksUseCase(fake).execute("/repo").onlyView).toBe(true);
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

    new WriteScanTicksUseCase(fake).execute("/repo", write());

    const held = fake.value as Record<string, Record<string, unknown>>;

    expect(Object.keys(held["/repo"]!)).toEqual([
      "describe",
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

    new WriteScanTicksUseCase(fake).execute("/repo", write());

    expect(new ReadScanTicksUseCase(fake).execute("/other").ticked).toEqual([
      "b",
    ]);
    expect(new ReadScanTicksUseCase(fake).execute("/repo").ticked).toEqual([
      "a",
    ]);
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

    const before = new ReadScanTicksUseCase(fake).execute("/other");

    expect(before.ticked).toEqual([]);

    new WriteScanTicksUseCase(fake).execute("/repo", write());

    expect(new ReadScanTicksUseCase(fake).execute("/other")).toEqual(before);
    expect((fake.value as Record<string, unknown>)["/other"]).toEqual({
      describe: true,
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

    new WriteScanTicksUseCase(fake).execute("/repo", write());

    expect(new ReadScanTicksUseCase(fake).execute("/off").ticked).toEqual([]);
    expect(new ReadScanTicksUseCase(fake).execute("/on").ticked).toEqual(["y"]);
    expect(new ReadScanTicksUseCase(fake).execute("/none").ticked).toEqual([
      "z",
    ]);
    expect(new ReadScanTicksUseCase(fake).execute("/null").ticked).toEqual([
      "w",
    ]);
  });

  it("rewriting the folder whose own entry had sensors off stores what was written", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: ["old"], sensors: false },
    });

    new WriteScanTicksUseCase(fake).execute("/repo", write({ ticked: ["a"] }));

    expect(new ReadScanTicksUseCase(fake).execute("/repo").ticked).toEqual([
      "a",
    ]);
  });

  it("writing another folder keeps the first", () => {
    const fake = new FakeScanTicks();

    new WriteScanTicksUseCase(fake).execute("/one", write({ ticked: ["x"] }));
    new WriteScanTicksUseCase(fake).execute("/two", write({ ticked: ["y"] }));

    expect(new ReadScanTicksUseCase(fake).execute("/one").ticked).toEqual([
      "x",
    ]);
    expect(new ReadScanTicksUseCase(fake).execute("/two").ticked).toEqual([
      "y",
    ]);
  });

  it("an unreadable file fails to read and is not replaced on write", () => {
    const fake = new FakeScanTicks();

    fake.place("not json");

    expect(() => new ReadScanTicksUseCase(fake).execute("/repo")).toThrow(
      "not valid JSON",
    );
    expect(() =>
      new WriteScanTicksUseCase(fake).execute("/repo", write()),
    ).toThrow("not valid JSON");
    expect(fake.text).toBe("not json");
    expect(fake.stores).toBe(0);
  });

  it("suite ticks and folds round trip and survive a second write of the same entry", () => {
    const fake = new FakeScanTicks();
    const entry = write({
      suites: { unit: { ticked: ["a"], known: ["a", "b"] } },
      folds: ["f"],
    });

    new WriteScanTicksUseCase(fake).execute("/repo", entry);
    new WriteScanTicksUseCase(fake).execute("/repo", entry);

    expect(new ReadScanTicksUseCase(fake).execute("/repo")).toMatchObject({
      suites: { unit: { ticked: ["a"], known: ["a", "b"] } },
      folds: ["f"],
    });
  });

  it("an old file without suites or folds reads both empty", () => {
    const fake = FakeScanTicks.holding({
      "/repo": { describe: true, ticked: ["a"] },
    });

    expect(new ReadScanTicksUseCase(fake).execute("/repo")).toMatchObject({
      suites: {},
      folds: [],
    });
  });

  it("absent suites and folds default on write", () => {
    const fake = new FakeScanTicks();

    new WriteScanTicksUseCase(fake).execute("/repo", {
      describe: true,
      ticked: [],
      onlyView: false,
    });

    expect((fake.value as Record<string, unknown>)["/repo"]).toEqual({
      describe: true,
      ticked: [],
      only_view: false,
      suites: {},
      folds: [],
    });
  });

  it("one invalid entry fails the read of both folders and the write, and a valid file reads both remembered", () => {
    const broken = FakeScanTicks.holding({
      "/a": { describe: true, ticked: [] },
      "/b": { ticked: [] },
    });

    for (const folder of ["/a", "/b"]) {
      expect(() => new ReadScanTicksUseCase(broken).execute(folder)).toThrow(
        "in the wrong form",
      );
    }

    expect(() =>
      new WriteScanTicksUseCase(broken).execute("/a", write()),
    ).toThrow("in the wrong form");
    expect(broken.stores).toBe(0);

    const valid = FakeScanTicks.holding({
      "/a": { describe: true, ticked: [] },
      "/b": { describe: false, ticked: [] },
    });

    expect(new ReadScanTicksUseCase(valid).execute("/a").remembered).toBe(true);
    expect(new ReadScanTicksUseCase(valid).execute("/b").remembered).toBe(true);
  });
});
