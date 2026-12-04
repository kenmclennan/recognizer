import { Repository, SelectionTally, TestsDigest } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { loadedUnchanged, sameStructure } from "../../src/loaded-unchanged";
import type { Loaded } from "../../src/scan-loading";
import { repositoryFrom } from "./repository-from";

const BASE: Loaded = {
  modules: [],
  scans: [],
  repository: Repository.empty,
  policy: [],
  standing: { a: { disc: "red", findings: [] } },
  folders: { a: "green" },
  selections: new SelectionTally().standings(),
  notices: [],
  findings: [],
  split: {},
  measured: {},
  sensors: [],
  overlays: [{ name: "coverage", overlay: {} as never }],
  overlaysUnreadable: [],
};

describe("loadedUnchanged", () => {
  it("is false when nothing was replaced yet", () => {
    expect(loadedUnchanged(null, BASE)).toBe(false);
  });

  it("is true for equal sensed fields, whatever the scans are", () => {
    const scans = [{ file: "scan.python.json", repository: Repository.empty }];

    expect(loadedUnchanged(BASE, { ...BASE })).toBe(true);
    expect(loadedUnchanged(BASE, { ...BASE, scans })).toBe(true);
  });

  it.each([
    ["policy", { policy: null }],
    ["standing", { standing: { a: { disc: "amber" as const, findings: [] } } }],
    [
      "selections",
      {
        selections: {
          repository: { count: 1, violations: 1, level: "violation" as const },
          byPath: {},
        },
      },
    ],
    ["baselineProblem", { baselineProblem: "unreadable" }],
    [
      "split",
      {
        split: {
          x: { shown: [{ id: "a" } as never], hidden: [], visible: [] },
        },
      },
    ],
    ["measured", { measured: { x: ["a"] } }],
    ["findings", { findings: [{ sensor: "x" } as never] }],
    ["sensors", { sensors: [{ name: "x" } as never] }],
    ["overlays", { overlays: [] }],
    [
      "overlaysUnreadable",
      { overlaysUnreadable: [{ name: "x", reason: "r" }] },
    ],
    ["tests", { tests: TestsDigest.of("x") }],
  ])("is false when %s differs", (_name, change) => {
    expect(loadedUnchanged(BASE, { ...BASE, ...change })).toBe(false);
  });
});

describe("loadedUnchanged folders", () => {
  it("a folder disc change is not unchanged", () => {
    expect(loadedUnchanged(BASE, { ...BASE })).toBe(true);
    expect(loadedUnchanged(BASE, { ...BASE, folders: { a: "red" } })).toBe(
      false,
    );
  });
});

describe("loadedUnchanged overlay reasons", () => {
  const unreadable = (reason: string) => ({
    ...BASE,
    overlaysUnreadable: [{ name: "x", reason }],
  });

  it("is false when only the reason differs", () => {
    expect(loadedUnchanged(unreadable("r"), unreadable("r"))).toBe(true);
    expect(loadedUnchanged(unreadable("r"), unreadable("s"))).toBe(false);
  });
});

describe("loadedUnchanged tests digest", () => {
  it("is false when only the tests digest differs", () => {
    expect(
      loadedUnchanged(
        { ...BASE, tests: TestsDigest.of("t1") },
        { ...BASE, tests: TestsDigest.of("t2") },
      ),
    ).toBe(false);
  });

  it("is true when the digests are equal or both absent", () => {
    expect(
      loadedUnchanged(
        { ...BASE, tests: TestsDigest.of("t1") },
        { ...BASE, tests: TestsDigest.of("t1") },
      ),
    ).toBe(true);
    expect(loadedUnchanged({ ...BASE }, { ...BASE })).toBe(true);
  });
});

describe("sameStructure", () => {
  const scan = {
    file: "scan.python.json",
    repository: repositoryFrom([{ modules: [], edges: [], commit: "c1" }]),
  };
  const WITH_SCAN: Loaded = { ...BASE, modules: ["a.py"], scans: [scan] };

  it("is false when nothing was applied yet", () => {
    expect(sameStructure(null, BASE)).toBe(false);
  });

  it("is true when only sensed data differs", () => {
    expect(
      sameStructure(WITH_SCAN, {
        ...WITH_SCAN,
        policy: null,
        findings: [{ sensor: "x" } as never],
        sensors: [{ name: "x" } as never],
        overlays: [],
        notices: ["n"],
      }),
    ).toBe(true);
  });

  it.each([
    ["modules", { modules: ["a.py", "b.py"] }],
    [
      "a scan document",
      { scans: [{ ...scan, scan: { commit: "c1", x: 1 } as never }] },
    ],
    [
      "a scan commit",
      {
        scans: [
          {
            ...scan,
            repository: repositoryFrom([
              { modules: [], edges: [], commit: "c2" },
            ]),
          },
        ],
      },
    ],
  ])("is false when %s differs", (_name, change) => {
    expect(sameStructure(WITH_SCAN, { ...WITH_SCAN, ...change })).toBe(false);
  });
});
