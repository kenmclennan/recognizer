import {
  analysisDescriptorOf,
  DEFAULT_STRUCTURE_SETTINGS,
  emptySelectionStandings,
  Repository,
  type SensorFindings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  inertSensors,
  NO_INPUTS,
  senseRepository,
  withSensors,
} from "../../src/sensor-run";
import {
  CURRENT,
  fixturePolicy,
  fixtureScan,
  secondSensorDocument,
  structureDocument,
} from "../fixtures";
import { documentText, readFindingsText } from "./sensor-findings-from";

const scans = [fixtureScan("check", "scan.json", CURRENT)];
const policy = fixturePolicy("check");

function headerAndSplit(document: SensorFindings) {
  const { findings, ...header } = document;

  return {
    document: header,
    shown: [...findings],
    hidden: [],
    visible: [...findings],
    measured: [],
  };
}

function readerOf(files: Record<string, string>) {
  return {
    readResults: async () => ({
      findings: {
        files: Object.entries(files).map(([name, text]) => ({
          name,
          ...headerAndSplit(readFindingsText(text, name)),
          modifiedMs: null,
        })),
        refused: [],
      },
      overlays: { files: [], refused: [] },
      documentOrder: Object.keys(files),
      standing: {},
      folders: {},
      selections: emptySelectionStandings(),
      refusals: {},
      freshness: {},
      lastRun: null,
    }),
  };
}

function statusOf(run: { statuses: { name: string }[] }, name: string) {
  return run.statuses.find((status) => status.name === name);
}

describe("senseRepository over an unreadable config", () => {
  it("names an invalid config and runs the structure sensor on defaults", async () => {
    const stored = structureDocument("check", policy);
    const run = await senseRepository(
      scans,
      {
        ...NO_INPUTS,
        configProblem: "sensors: [ is not valid",
        configDisplayName: ".recognizer/config.yaml",
      },
      readerOf({ structure: documentText(stored) }),
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, stored),
      {},
    );

    expect(statusOf(run, ".recognizer/config.yaml")).toMatchObject({
      status: "failed",
    });
    expect(statusOf(run, "structure")).toMatchObject({ status: "ran" });
  });
});

describe("senseRepository over the row states core publishes", () => {
  const statusesFor = async (
    files: Record<string, string>,
    rows: Parameters<typeof senseRepository>[4],
    refused: { name: string; reason: string }[] = [],
    registeredSensors: string[] = [],
    descriptor = analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS),
  ) => {
    const reader = readerOf(files);
    const run = await senseRepository(
      scans,
      { ...NO_INPUTS, registeredSensors },
      {
        readResults: async () => {
          const stored = await reader.readResults();

          return { ...stored, findings: { ...stored.findings, refused } };
        },
      },
      descriptor,
      rows,
    );

    return run.statuses;
  };
  const lint = {
    lint: documentText({
      ...secondSensorDocument("shop/main.py"),
      sensor: { name: "lint", version: "1" },
    }),
  };

  it("names the unreadable manifest's reason on a failed row core publishes with no findings file", async () => {
    const reader = readerOf({});
    const run = await senseRepository(
      scans,
      { ...NO_INPUTS, registeredSensors: ["crap"] },
      reader,
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS),
      { crap: "failed" },
      { crap: "recognizer-sense-crapp manifest exited 127" },
    );

    expect(statusOf(run, "crap")).toEqual({
      name: "crap",
      status: "failed",
      reason: "recognizer-sense-crapp manifest exited 127",
    });
  });

  it("takes a ran or stale status from the published state", async () => {
    const ran = await statusesFor(lint, { lint: "ran" });
    const stale = await statusesFor(lint, { lint: "stale" });

    expect(ran.find(({ name }) => name === "lint")?.status).toBe("ran");
    expect(stale.find(({ name }) => name === "lint")?.status).toBe("stale");
  });

  it("builds a failed row from a published failed state with the file's own reason, and none from a refused name core does not list", async () => {
    const statuses = await statusesFor({}, { broken: "failed" }, [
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

  it("falls back to the could-not-be-read reason when no file error is available", async () => {
    const statuses = await statusesFor({}, { broken: "failed" }, []);

    expect(statuses.find(({ name }) => name === "broken")).toEqual({
      name: "broken",
      status: "failed",
      reason: "could not be read",
    });
  });

  it("shows a refused name as ran when core's row says ran and the file is readable", async () => {
    const statuses = await statusesFor(lint, { lint: "ran" }, [
      { name: "lint", reason: "x" },
    ]);

    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
    expect(
      statuses.some(
        ({ name, status }) => name === "lint" && status === "failed",
      ),
    ).toBe(false);
  });

  it("builds one failed structure row with its own reason from a refused structure file", async () => {
    const statuses = await statusesFor({}, { structure: "failed" }, [
      { name: "structure", reason: "bad json" },
    ]);
    const rows = statuses.filter(({ name }) => name === "structure");

    expect(rows).toEqual([
      { name: "structure", status: "failed", reason: "bad json" },
    ]);
  });

  it("builds no structure row from a refused structure name core does not publish as failed", async () => {
    const stored = structureDocument("check", policy);
    const statuses = await statusesFor(
      {},
      {},
      [{ name: "structure", reason: "bad json" }],
      [],
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, stored),
    );
    const rows = statuses.filter(({ name }) => name === "structure");

    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("ran");
  });

  it("falls back to the could-not-be-read reason for a failed structure row with no refusal", async () => {
    const statuses = await statusesFor({}, { structure: "failed" });

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "could not be read" },
    ]);
  });

  it("builds one structure row, failed, over a published failed state when the analysis ran", async () => {
    const stored = structureDocument("check", policy);
    const statuses = await statusesFor(
      {},
      { structure: "failed" },
      [{ name: "structure", reason: "bad json" }],
      [],
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, stored),
    );
    const rows = statuses.filter(({ name }) => name === "structure");

    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("failed");
  });

  it("builds a failed structure row and a ran lint row from a mixed published state", async () => {
    const statuses = await statusesFor(
      lint,
      { structure: "failed", lint: "ran" },
      [{ name: "structure", reason: "bad json" }],
    );

    expect(statuses.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "bad json" },
    ]);
    expect(statuses.filter(({ name }) => name === "lint")).toHaveLength(1);
    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
  });

  it("builds a not run row from a published not run state and from a registered name core does not list", async () => {
    const statuses = await statusesFor({}, { idle: "not run" }, [], ["late"]);

    expect(statuses.find(({ name }) => name === "idle")).toEqual({
      name: "idle",
      status: "not run",
    });
    expect(statuses.find(({ name }) => name === "late")).toEqual({
      name: "late",
      status: "not run",
    });
  });

  it("builds an off row from a published off state", async () => {
    const statuses = await statusesFor({}, { spare: "off" });

    expect(statuses.filter(({ name }) => name === "spare")).toEqual([
      { name: "spare", status: "off" },
    ]);
  });

  it("lets a stored file win over a published off state", async () => {
    const statuses = await statusesFor(lint, { lint: "off" });

    expect(statuses.filter(({ name }) => name === "lint")).toHaveLength(1);
    expect(statuses.find(({ name }) => name === "lint")?.status).toBe("ran");
  });

  it("returns one row per name over a mixed set of published states", async () => {
    const statuses = await statusesFor(lint, {
      lint: "ran",
      b: "not run",
      c: "off",
      d: "failed",
    });
    const names = statuses
      .map(({ name }) => name)
      .filter((name) => name !== "structure");

    expect(names.sort()).toEqual(["b", "c", "d", "lint"]);
    expect(statuses.find(({ name }) => name === "c")?.status).toBe("off");
  });
});

describe("the structure row's time and the unreadable published state", () => {
  const empty = {
    modules: [],
    scans: [],
    repository: Repository.empty,
    policy: null,
    notices: [],
    findings: [],
    split: {},
    standing: {},
    folders: {},
    selections: emptySelectionStandings(),
    measured: {},
    sensors: [],
  };
  const stored = structureDocument("check", policy);
  const structureText = documentText(stored as unknown as SensorFindings);

  const withFile = (modifiedMs: number | null) => {
    const reader = readerOf({ structure: structureText });

    return {
      readResults: async () => {
        const read = await reader.readResults();

        return {
          ...read,
          findings: {
            ...read.findings,
            files: read.findings.files.map((file) => ({ ...file, modifiedMs })),
          },
        };
      },
    };
  };

  it("takes the structure row's modified time from the published status", async () => {
    const run = await senseRepository(
      scans,
      NO_INPUTS,
      withFile(7),
      analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS, stored, [], 99),
      {},
    );

    expect(statusOf(run, "structure")).toMatchObject({
      status: "ran",
      modifiedMs: 99,
    });
  });

  it("builds no structure status when the published analysis cannot be read", async () => {
    const loaded = await withSensors(empty, {
      ...inertSensors,
      ...withFile(7),
      analysis: async () => {
        throw new Error("the service is gone");
      },
    });

    expect(loaded.sensors.some(({ name }) => name === "structure")).toBe(false);
    expect(loaded.split.structure).toBeDefined();
  });

  it("builds the failed structure row when the analysis cannot be read but rows say failed", async () => {
    const reader = withFile(7);
    const loaded = await withSensors(empty, {
      ...inertSensors,
      readResults: async () => ({
        ...(await reader.readResults()),
        findings: {
          files: [],
          refused: [{ name: "structure", reason: "bad json" }],
        },
      }),
      analysis: async () => {
        throw new Error("the service is gone");
      },
      rows: async () => ({ structure: "failed" }),
    });

    expect(loaded.sensors.filter(({ name }) => name === "structure")).toEqual([
      { name: "structure", status: "failed", reason: "bad json" },
    ]);
  });
});

describe("withSensors tests hash without a listing", () => {
  const empty = {
    modules: [],
    scans: [],
    repository: Repository.empty,
    policy: null,
    notices: [],
    findings: [],
    split: {},
    standing: {},
    folders: {},
    selections: emptySelectionStandings(),
    measured: {},
    sensors: [],
  };

  it("is null when the port has none and when it throws", async () => {
    const none = await withSensors(empty, inertSensors);
    const failed = await withSensors(empty, {
      ...inertSensors,
      readTestsHash: async () => {
        throw new Error("no git");
      },
    });

    expect(none.tests).toBeNull();
    expect(failed.tests).toBeNull();
  });
});

describe("withSensors over answered lists", () => {
  const record = (id: string) => ({ id }) as never;

  function listed(shown: string[], hidden: string[]) {
    const document = readFindingsText(
      documentText(secondSensorDocument("shop/main.py")),
      "lint",
    );
    const { findings: _records, ...header } = document;

    return {
      readResults: async () => ({
        findings: {
          files: [
            {
              name: "lint",
              document: header,
              modifiedMs: null,
              shown: shown.map(record),
              hidden: hidden.map(record),
              visible: shown.map(record),
              measured: [],
            },
          ],
          refused: [],
        },
        overlays: { files: [], refused: [] },
        documentOrder: ["lint"],
        standing: {},
        folders: {},
        selections: emptySelectionStandings(),
        refusals: {},
        freshness: {},
        lastRun: null,
      }),
    };
  }

  it("keeps exactly the answered shown and hidden lists in the split", async () => {
    const loaded = await withSensors(
      {
        modules: [],
        scans: [],
        repository: Repository.empty,
        policy: null,
        notices: [],
        findings: [],
        split: {},
        standing: {},
        folders: {},
        selections: emptySelectionStandings(),
        measured: {},
        sensors: [],
      },
      { ...inertSensors, ...listed(["a"], ["b"]) },
    );

    expect(loaded.split.lint).toEqual({
      shown: [record("a")],
      hidden: [record("b")],
      visible: [record("a")],
      sentences: {},
    });
  });

  it("counts shown and hidden records as the status findings", async () => {
    const counted = async (shown: string[], hidden: string[]) =>
      (
        await senseRepository(
          scans,
          NO_INPUTS,
          listed(shown, hidden),
          analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS),
          { lint: "ran" },
        )
      ).statuses.find((status) => status.name === "lint")?.findings;

    expect(await counted(["a", "b"], ["c"])).toBe(3);
    expect(await counted([], [])).toBe(0);
  });
});

describe("withSensors passes the documents in the order the answer gives", () => {
  const document = readFindingsText(
    documentText(secondSensorDocument("shop/main.py")),
    "lint",
  );
  const { findings: _records, ...header } = document;

  const fileOf = (name: string) => ({
    name,
    document: { ...header, sensor: { name, version: "1" } },
    modifiedMs: null,
    shown: [],
    hidden: [],
    visible: [],
    measured: [],
  });

  const emptyLoaded = {
    modules: [],
    scans: [],
    repository: Repository.empty,
    policy: null,
    notices: [],
    findings: [],
    split: {},
    standing: {},
    folders: {},
    selections: emptySelectionStandings(),
    measured: {},
    sensors: [],
  };

  const answering = (names: string[], documentOrder: string[]) => ({
    ...inertSensors,
    readResults: async () => ({
      findings: { files: names.map(fileOf), refused: [] },
      overlays: { files: [], refused: [] },
      documentOrder,
      standing: {},
      folders: {},
      selections: emptySelectionStandings(),
      refusals: {},
      freshness: {},
      lastRun: null,
    }),
  });

  it("lists exactly the named documents in the named order", async () => {
    const loaded = await withSensors(
      emptyLoaded,
      answering(["review", "structure", "lint"], ["structure", "lint"]),
    );

    expect(loaded.findings.map(({ sensor }) => sensor.name)).toEqual([
      "structure",
      "lint",
    ]);
  });

  it("skips a name with no file", async () => {
    const loaded = await withSensors(
      emptyLoaded,
      answering(["lint"], ["structure", "lint"]),
    );

    expect(loaded.findings.map(({ sensor }) => sensor.name)).toEqual(["lint"]);
  });
});
