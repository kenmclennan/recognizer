import { describe, expect, it } from "vitest";
import {
  ResultRowRules,
  type ResultRowSensor,
  type ResultRowsInput,
  StructureChanges,
  TickedRows,
} from "../../src/index.js";

function input(over: Partial<ResultRowsInput> = {}): ResultRowsInput {
  return {
    scan: { scannedAt: 5, changes: { files: [], moved: null } },
    sensors: [],
    descriptions: {
      lines: { kind: "read", at: 9, described: ["a", "b"], stale: [] },
      scope: null,
    },
    run: { running: [], failures: {}, ranAt: {} },
    scanning: false,
    ticks: { describe: false, ticked: null, armed: [], suites: {} },
    describerRegistered: false,
    rowSensors: [],
    modules: [],
    added: [],
    ...over,
  };
}

function sensor(name: string, scoped = false): ResultRowSensor {
  return { name, runsTests: false, scoped };
}

function changes(...paths: string[]) {
  return {
    scannedAt: 5,
    changes: { files: paths.map((path) => ({ path })), moved: null },
  };
}

describe("result rows", () => {
  it("lists Structure, then Descriptions when a describer is registered, then each sensor in order", () => {
    const rowSensors = [sensor("x", true), sensor("y")];
    const registered = ResultRowRules.of(
      input({ describerRegistered: true, rowSensors, modules: ["a"] }),
    ).rows();

    expect(registered.rows.map(({ key }) => key)).toEqual([
      "scan",
      "describe",
      "x",
      "y",
    ]);
    expect(
      registered.rows.filter(({ tickable }) => !tickable).map(({ key }) => key),
    ).toEqual(["scan"]);
    expect(registered.rows.map(({ scoped }) => scoped)).toEqual([
      false,
      false,
      true,
      false,
    ]);

    const unregistered = ResultRowRules.of(
      input({ describerRegistered: false, rowSensors, modules: ["a"] }),
    ).rows();

    expect(unregistered.rows.map(({ key }) => key)).toEqual(["scan", "x", "y"]);
  });

  it("reads Structure from the scan and never from the plan", () => {
    const answer = ResultRowRules.of(
      input({
        scan: changes("a"),
        rowSensors: [sensor("x")],
        modules: ["a"],
        freshness: {},
        plan: undefined,
      }),
    ).rows();

    expect(answer.rows[0]?.state).toEqual({
      kind: "out-of-date",
      modules: ["a"],
    });
    expect(answer.rows[1]?.state).toEqual({ kind: "checking" });
  });

  it("changes only Structure's files and updates them with every ticked row's files", () => {
    const answer = ResultRowRules.of(
      input({
        scan: changes("b.py", "new.py"),
        added: ["new.py"],
        modules: ["a.py", "b.py", "c.py"],
        rowSensors: [sensor("x"), sensor("y")],
        ticks: { describe: false, ticked: ["x"], armed: [], suites: {} },
        freshness: {},
        plan: {
          view: { gaps: { x: ["c.py"], y: ["a.py"] }, never: [] },
          settled: true,
        },
      }),
    ).rows();

    expect(answer.changed).toEqual(["b.py", "new.py"]);
    expect(answer.update).toEqual(["b.py", "c.py", "new.py"]);
  });

  it("updates nothing and changes nothing when every row is current", () => {
    const answer = ResultRowRules.of(
      input({
        modules: ["a", "b"],
        rowSensors: [sensor("x")],
        freshness: {},
        plan: { view: { gaps: {}, never: [] }, settled: true },
      }),
    ).rows();

    expect(answer.changed).toEqual([]);
    expect(answer.update).toEqual([]);
    expect(answer.rows[0]?.state).toEqual({ kind: "current", at: 5 });
  });

  it("changes nothing while Structure is running though files changed", () => {
    const given = input({
      scan: changes("a"),
      modules: ["a"],
      scanning: true,
      extracting: true,
    });
    const answer = ResultRowRules.of(given).rows();

    expect(answer.rows[0]?.state).toEqual({
      kind: "running",
      done: null,
      total: null,
    });
    expect(answer.changed).toEqual([]);
    expect(StructureChanges.of(given).within(["a"])).toEqual(["a"]);
  });

  const nudgeRows = [
    sensor("u", true),
    sensor("v", false),
    sensor("w", true),
    sensor("z", true),
  ];
  const nudge = (over: Partial<ResultRowsInput> = {}) =>
    input({
      modules: ["a"],
      rowSensors: nudgeRows,
      ticks: {
        describe: false,
        ticked: ["v", "w", "z"],
        armed: [],
        suites: {},
      },
      freshness: {},
      plan: { view: { gaps: {}, never: ["u", "v", "w", "z"] }, settled: true },
      ...over,
    });

  it("nudges for the first scoped ticked row that never ran", () => {
    expect(ResultRowRules.of(nudge()).rows().neverRun).toBe("w");
  });

  it("does not nudge when a file changed", () => {
    const answer = ResultRowRules.of(nudge({ scan: changes("a") })).rows();

    expect(answer.neverRun).toBeNull();
    expect(answer.changed).toEqual(["a"]);
  });

  it("does not nudge when no scoped row is both ticked and never run", () => {
    const answer = ResultRowRules.of(
      nudge({ rowSensors: nudgeRows.slice(0, 2) }),
    ).rows();

    expect(answer.neverRun).toBeNull();
  });

  it("ticks a test-running sensor by its suites and a plain sensor by the ticked list", () => {
    const tester: ResultRowSensor = {
      name: "t",
      runsTests: true,
      scoped: false,
      suites: [
        { name: "s1", language: "python" },
        { name: "s2", language: "python" },
      ],
    };
    const plain = sensor("p");
    const rowSensors = [tester, plain];
    const suites = { t: { ticked: ["s1"], known: ["s1", "s2"] } };
    const ticks = { describe: false, ticked: null, armed: ["t"], suites };

    expect(TickedRows.of(ticks, rowSensors).ticked("t")).toBe(true);
    expect(
      TickedRows.of(
        {
          ...ticks,
          suites: { t: { ticked: [], known: ["s1", "s2"] } },
        },
        rowSensors,
      ).ticked("t"),
    ).toBe(false);
    expect(TickedRows.of(ticks, rowSensors).ticked("p")).toBe(true);
    expect(
      TickedRows.of({ ...ticks, ticked: [] }, rowSensors).ticked("p"),
    ).toBe(false);
    expect(
      TickedRows.of({ ...ticks, ticked: [] }, rowSensors).ticked("scan"),
    ).toBe(true);
    expect(TickedRows.of(ticks, []).ticked("describe")).toBe(false);
    expect(
      TickedRows.of({ ...ticks, describe: true }, []).ticked("describe"),
    ).toBe(true);
  });
});
