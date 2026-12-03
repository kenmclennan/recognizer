import { describe, expect, it } from "vitest";
import {
  type SensorFindingsFile,
  type SensorProblem,
  type SensorRowState,
  SensorStatusBoard,
  type SensorStatusFacts,
} from "../../src/index.js";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function fileOf(
  name: string,
  over: Partial<SensorFindingsFile> = {},
): SensorFindingsFile {
  return {
    name,
    document: {
      sensor: { name, version: "1" },
      commit: COMMIT,
      modified: false,
      settings: {},
    },
    modifiedMs: null,
    findings: 0,
    ...over,
  };
}

function boardOf(facts: Partial<SensorStatusFacts>): SensorStatusBoard {
  return new SensorStatusBoard({
    problems: [],
    rows: {},
    held: [],
    files: [],
    refused: [],
    unreadable: {},
    registered: [],
    refusals: {},
    ...facts,
  });
}

function statusesFor(
  files: SensorFindingsFile[],
  rows: Record<string, SensorRowState>,
  refused: SensorProblem[] = [],
  registered: string[] = [],
) {
  return boardOf({
    files,
    rows,
    refused,
    registered,
    held: Object.keys(rows),
  }).statuses();
}

const lint = [fileOf("lint")];

describe("SensorStatusBoard over an unreadable config", () => {
  it("names an invalid config and runs the structure sensor on defaults", () => {
    const statuses = boardOf({
      problems: [
        { name: ".recognizer/config.yaml", reason: "sensors: [ is not valid" },
      ],
      files: [fileOf("structure")],
    }).statuses();

    expect(
      statuses.find(({ name }) => name === ".recognizer/config.yaml"),
    ).toMatchObject({ status: "failed" });
    expect(statuses.find(({ name }) => name === "structure")).toMatchObject({
      status: "ran",
    });
  });
});

describe("SensorStatusBoard over the row states core publishes", () => {
  it("names the unreadable manifest's reason on a failed row core publishes with no findings file", () => {
    const statuses = boardOf({
      registered: ["crap"],
      rows: { crap: "failed" },
      unreadable: { crap: "its manifest command exited 127" },
    }).statuses();

    expect(statuses.find(({ name }) => name === "crap")).toEqual({
      name: "crap",
      status: "failed",
      reason: "its manifest command exited 127",
    });
  });

  it("takes a ran or stale status from the published state", () => {
    const ran = statusesFor(lint, { lint: "ran" });
    const stale = statusesFor(lint, { lint: "stale" });

    expect(ran.find(({ name }) => name === "lint")?.status).toBe("ran");
    expect(stale.find(({ name }) => name === "lint")?.status).toBe("stale");
  });

  it("shows a stale published row as ran when the service holds no result for its findings file", () => {
    const statuses = boardOf({
      files: lint,
      rows: { lint: "stale" },
      held: [],
    }).statuses();

    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
  });

  it("builds a failed row from a published failed state with the file's own reason, and none from a refused name core does not list", () => {
    const statuses = statusesFor([], { broken: "failed" }, [
      { name: "broken", reason: "bad json" },
      { name: "skewed", reason: "bad json" },
    ]);

    expect(statuses.find(({ name }) => name === "broken")).toEqual({
      name: "broken",
      status: "failed",
      reason: "bad json",
    });
    expect(statuses.find(({ name }) => name === "skewed")).toBeUndefined();
  });

  it("falls back to the could-not-be-read reason when no file error is available", () => {
    const statuses = statusesFor([], { broken: "failed" }, []);

    expect(statuses.find(({ name }) => name === "broken")).toEqual({
      name: "broken",
      status: "failed",
      reason: "could not be read",
    });
  });

  it("shows a refused name as ran when core's row says ran and the file is readable", () => {
    const statuses = statusesFor(lint, { lint: "ran" }, [
      { name: "lint", reason: "x" },
    ]);

    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
    expect(
      statuses.some(
        ({ name, status }) => name === "lint" && status === "failed",
      ),
    ).toBe(false);
  });

  it("builds one failed structure row with its own reason from a refused structure file", () => {
    const statuses = statusesFor([], { structure: "failed" }, [
      { name: "structure", reason: "bad json" },
    ]);

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "bad json" },
    ]);
  });

  it("builds no structure row from a refused structure name core does not publish as failed", () => {
    const statuses = statusesFor([], {}, [
      { name: "structure", reason: "bad json" },
    ]);

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([]);
  });

  it("falls back to the could-not-be-read reason for a failed structure row with no refusal", () => {
    const statuses = statusesFor([], { structure: "failed" });

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "could not be read" },
    ]);
  });

  it("builds one structure row, failed, over a published failed state with a refusal", () => {
    const statuses = statusesFor([], { structure: "failed" }, [
      { name: "structure", reason: "bad json" },
    ]);
    const rows = statuses.filter(({ name }) => name === "structure");

    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("failed");
  });

  it("builds a failed structure row and a ran lint row from a mixed published state", () => {
    const statuses = statusesFor(lint, { structure: "failed", lint: "ran" }, [
      { name: "structure", reason: "bad json" },
    ]);

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "bad json" },
    ]);
    expect(statuses.filter(({ name }) => name === "lint")).toHaveLength(1);
    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
  });

  it("builds a not run row from a published not run state and from a registered name core does not list", () => {
    const statuses = statusesFor([], { idle: "not run" }, [], ["late"]);

    expect(statuses.find(({ name }) => name === "idle")).toEqual({
      name: "idle",
      status: "not run",
    });
    expect(statuses.find(({ name }) => name === "late")).toEqual({
      name: "late",
      status: "not run",
    });
  });

  it("builds an off row from a published off state", () => {
    const statuses = statusesFor([], { spare: "off" });

    expect(statuses.filter(({ name }) => name === "spare")).toEqual([
      { name: "spare", status: "off" },
    ]);
  });

  it("lets a stored file win over a published off state", () => {
    const statuses = statusesFor(lint, { lint: "off" });

    expect(statuses.filter(({ name }) => name === "lint")).toHaveLength(1);
    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
  });

  it("returns one row per name over a mixed set of published states", () => {
    const statuses = statusesFor(lint, {
      lint: "ran",
      b: "not run",
      c: "off",
      d: "failed",
    });

    expect(statuses.map(({ name }) => name).sort()).toEqual([
      "b",
      "c",
      "d",
      "lint",
    ]);
    expect(statuses.find(({ name }) => name === "c")?.status).toBe("off");
  });
});

describe("SensorStatusBoard over a findings file", () => {
  it("takes the structure sensor's modified time from its findings file", () => {
    const statuses = boardOf({
      files: [fileOf("structure", { modifiedMs: 99 })],
    }).statuses();

    expect(statuses.find(({ name }) => name === "structure")).toMatchObject({
      status: "ran",
      modifiedMs: 99,
    });
  });

  it("names a report time only for a sensor that is not registered", () => {
    const reported = fileOf("lint", {
      document: { ...fileOf("lint").document, reportedAt: "2026-01-01" },
    });

    expect(boardOf({ files: [reported] }).statuses()[0]?.reported).toEqual({
      at: "2026-01-01",
      commit: COMMIT,
    });
    expect(
      boardOf({ files: [reported], registered: ["lint"] }).statuses()[0]
        ?.reported,
    ).toBeUndefined();
  });

  it("carries a sensor's refusal on every row but a failed one", () => {
    const refusal = { reason: "no tests", at: 5 };
    const statuses = boardOf({
      files: lint,
      rows: { broken: "failed" },
      refusals: { lint: refusal, broken: refusal },
    }).statuses();

    expect(statuses.find(({ name }) => name === "lint")?.refusal).toEqual(
      refusal,
    );
    expect(
      statuses.find(({ name }) => name === "broken")?.refusal,
    ).toBeUndefined();
  });
});
