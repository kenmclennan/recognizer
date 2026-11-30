import { describe, expect, it } from "vitest";
import {
  analysisState,
  describeState,
  type ResultInput,
  runningState,
  scanState,
  sensorState,
  structureChanged,
} from "../../src/index.js";

function input(over: Partial<ResultInput> = {}): ResultInput {
  return {
    scan: { scannedAt: 5, changes: { files: [], moved: null } },
    sensors: [],
    descriptions: {
      lines: { kind: "read", at: 9, described: ["a", "b"], stale: [] },
      scope: null,
    },
    run: { running: [], failures: {}, ranAt: {} },
    scanning: false,
    ...over,
  };
}

describe("result state", () => {
  it("a scan with changed files in scope is out of date for those files", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [{ path: "a" }], moved: null } },
    });

    expect(structureChanged(given, ["a", "b"])).toEqual(["a"]);
    expect(scanState(given, ["a", "b"])).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
  });

  it("a moved scan with no changed file changes no module in scope", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [], moved: {} } },
    });

    expect(structureChanged(given, ["a", "b"])).toEqual([]);
    expect(scanState(given, ["a", "b"])).toEqual({
      kind: "current",
      at: 5,
    });
  });

  it("a moved scan with one changed file lists only that file", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [{ path: "a" }], moved: {} } },
    });

    expect(structureChanged(given, ["a", "b"])).toEqual(["a"]);
  });

  it("a moved scan with no changed file leaves analysis current", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [], moved: {} } },
      sensors: [{ name: "structure", status: "ran", modified: false }],
      plan: { view: { gaps: {}, never: [] } },
    });

    expect(analysisState(given, ["a"]).kind).toBe("current");
  });

  it("a sensor with no result reads never-run before a scan and out-of-date after one, and one that ran reads current", () => {
    const gaps = new Map<string, string[]>();

    expect(sensorState("crap", input({ scan: null }), ["a"], gaps)).toEqual({
      kind: "never-run",
    });
    expect(sensorState("crap", input(), ["a"], gaps)).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
    expect(
      sensorState(
        "crap",
        input({ sensors: [{ name: "crap", status: "ran", modifiedMs: 7 }] }),
        ["a"],
        gaps,
      ),
    ).toEqual({ kind: "current", at: 7 });
  });

  it("a never-run answer from a plan that predates a finished run reads checking, then current once the plan settles", () => {
    const gaps = new Map<string, string[]>();
    const sensors = [
      { name: "mutation", status: "ran" as const, modifiedMs: 7 },
    ];
    const run = { running: [], failures: {}, ranAt: { mutation: 9 } };
    const before = { gaps: {}, never: ["mutation"] };
    const after = { gaps: {}, never: [] };

    expect(
      sensorState(
        "mutation",
        input({
          freshness: {},
          sensors,
          run,
          plan: { view: before, settled: false },
        }),
        ["a"],
        gaps,
      ),
    ).toEqual({ kind: "checking" });
    expect(
      sensorState(
        "mutation",
        input({
          freshness: {},
          sensors,
          run,
          plan: { view: after, settled: true },
        }),
        ["a"],
        gaps,
      ),
    ).toEqual({ kind: "current", at: 9 });
    expect(
      sensorState(
        "mutation",
        input({ freshness: {}, plan: { view: before, settled: true } }),
        ["a"],
        gaps,
      ),
    ).toEqual({ kind: "never-run" });
  });

  it("a sensor with a planned gap is out of date for the gap", () => {
    const gaps = new Map<string, string[]>();
    const given = input({
      freshness: {},
      sensors: [{ name: "crap", status: "ran", modifiedMs: 7 }],
      plan: { view: { gaps: { crap: ["a"] }, never: [] } },
    });

    expect(sensorState("crap", given, ["a", "b"], gaps)).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
    expect(gaps.get("crap")).toEqual(["a"]);
  });

  it("a recorded failure reads failed with the time it ran", () => {
    const given = input({
      run: { running: [], failures: { crap: "boom" }, ranAt: { crap: 3 } },
    });

    expect(sensorState("crap", given, [], new Map())).toEqual({
      kind: "failed",
      at: 3,
    });
  });

  it("a running sensor carries the reported progress", () => {
    const given = input({
      scanning: true,
      run: { running: ["crap"], failures: {}, ranAt: {} },
      sensorProgress: { name: "crap", progress: { done: 2, total: 4 } },
    });

    expect(runningState("crap", given)).toEqual({
      kind: "running",
      done: 2,
      total: 4,
    });
  });

  it("descriptions with nothing described read never-run before a scan", () => {
    const given = input({
      scan: null,
      descriptions: { lines: { kind: "unread" }, scope: null },
    });

    expect(describeState(given, ["a"], new Map())).toEqual({
      kind: "never-run",
    });
  });

  it("descriptions with nothing described read out of date over the scope's files after a scan", () => {
    const given = input({
      descriptions: { lines: { kind: "unread" }, scope: null },
    });
    const gaps = new Map<string, string[]>();

    expect(describeState(given, ["a", "b"], gaps)).toEqual({
      kind: "out-of-date",
      modules: ["a", "b"],
    });
    expect(gaps.get("describe")).toEqual(["a", "b"]);
  });

  it("descriptions out of date name only the stale files in scope", () => {
    const given = input({
      descriptions: {
        lines: {
          kind: "read",
          at: 9,
          described: ["a", "b"],
          stale: ["a", "b"],
        },
        scope: ["b"],
      },
      plan: { view: { gaps: {}, never: [] } },
    });

    expect(describeState(given, ["a", "b"], new Map())).toEqual({
      kind: "out-of-date",
      modules: ["b"],
    });
  });

  it("descriptions with files described only outside the scope read out of date over the scope's files after a scan", () => {
    const given = input({
      descriptions: {
        lines: { kind: "read", at: 9, described: ["a"], stale: [] },
        scope: ["b"],
      },
      plan: { view: { gaps: {}, never: [] } },
    });

    expect(describeState(given, ["b"], new Map())).toEqual({
      kind: "out-of-date",
      modules: ["b"],
    });
  });

  it("a failure or a running describe beats the published lines", () => {
    const stale = {
      lines: {
        kind: "read" as const,
        at: 9,
        described: ["a"],
        stale: ["a"],
      },
      scope: null,
    };
    const failed = input({
      descriptions: stale,
      run: { running: [], failures: { describe: "x" }, ranAt: { describe: 3 } },
      plan: { view: { gaps: {}, never: [] } },
    });
    const running = input({
      descriptions: stale,
      run: { running: ["describe"], failures: {}, ranAt: {} },
      scanning: true,
      plan: { view: { gaps: {}, never: [] } },
    });

    expect(describeState(failed, ["a"], new Map())).toEqual({
      kind: "failed",
      at: 3,
    });
    expect(describeState(running, ["a"], new Map()).kind).toBe("running");
  });

  it("structural analysis from another commit is out of date", () => {
    const given = input({
      sensors: [
        { name: "structure", status: "ran", commit: "old", modified: false },
      ],
      plan: { view: { gaps: {}, never: [] } },
      scansCommit: { commit: "new", modified: false },
    });

    expect(analysisState(given, ["a"])).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
  });

  const matching = (files: { path: string }[]) =>
    input({
      scan: { scannedAt: 5, changes: { files, moved: null } },
      sensors: [
        { name: "structure", status: "ran", commit: "c", modified: false },
      ],
      plan: { view: { gaps: {}, never: [] } },
      scansCommit: { commit: "c", modified: false },
    });

  it("structural analysis with pending changes is out of date though the commit matches", () => {
    expect(analysisState(matching([{ path: "a" }]), ["a"])).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
  });

  it("structural analysis with no pending changes and a matching commit is current", () => {
    const state = analysisState(matching([]), ["a"]);

    expect(state.kind).toBe("current");
  });

  it("pending changes outside the scoped modules leave structural analysis current", () => {
    const state = analysisState(matching([{ path: "a" }]), ["b"]);

    expect(state.kind).toBe("current");
  });

  it("structural analysis names only the pending files in scope", () => {
    expect(
      analysisState(matching([{ path: "a" }, { path: "x" }]), ["a", "b"]),
    ).toEqual({ kind: "out-of-date", modules: ["a"] });
  });

  it("an added file outside the scanned modules is out of date for the scan and structural analysis", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [{ path: "n" }], moved: null } },
    });

    expect(structureChanged(given, ["a", "b"])).toEqual([]);
    expect(scanState(given, ["a", "b"]).kind).toBe("current");
    expect(analysisState(matching([{ path: "n" }]), ["a", "b"]).kind).toBe(
      "current",
    );
    expect(structureChanged(given, ["a", "b"], ["n"])).toEqual(["n"]);
    expect(scanState(given, ["a", "b"], ["n"])).toEqual({
      kind: "out-of-date",
      modules: ["n"],
    });
    expect(analysisState(matching([{ path: "n" }]), ["a", "b"], ["n"])).toEqual(
      { kind: "out-of-date", modules: ["n"] },
    );
  });

  it("an edited file, an added file and a current file are each listed once", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [{ path: "a" }], moved: null } },
    });

    expect(structureChanged(given, ["a", "b"], ["n"])).toEqual(["a", "n"]);
  });

  it("an added path that is also a module is listed once", () => {
    const given = input({
      scan: { scannedAt: 5, changes: { files: [{ path: "a" }], moved: null } },
    });

    expect(structureChanged(given, ["a", "b"], ["a"])).toEqual(["a"]);
  });

  it("an added path sharing a prefix with a module is its own entry", () => {
    expect(structureChanged(input(), ["a.ts"], ["a.tsx"])).toEqual(["a.tsx"]);
  });
});
