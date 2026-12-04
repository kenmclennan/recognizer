import {
  Repository,
  SelectionTally,
  type SensorFindings,
  TestsDigest,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import type { Loaded } from "../../src/scan-loading";
import {
  InertSensors,
  SensorLoading,
  type SensorsPort,
} from "../../src/sensor-run";
import {
  fixturePolicy,
  secondSensorDocument,
  structureDocument,
} from "../fixtures";
import { documentText, readFindingsText } from "./sensor-findings-from";

const inert = (overrides: Partial<SensorsPort>): SensorsPort =>
  Object.assign(new InertSensors(), overrides);

const withSensors = (loaded: Loaded, port: SensorsPort) =>
  new SensorLoading(port).load(loaded);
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
      selections: new SelectionTally().standings(),
      refusals: {},
      freshness: {},
      lastRun: null,
    }),
  };
}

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
    selections: new SelectionTally().standings(),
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

  it("builds the structure status from its findings file through withSensors", async () => {
    const loaded = await withSensors(
      empty,
      inert({
        ...withFile(7),
      }),
    );

    expect(loaded.sensors.some(({ name }) => name === "structure")).toBe(true);
    expect(loaded.split.structure).toBeDefined();
  });

  it("builds the failed structure row when its findings file is refused and rows say failed", async () => {
    const reader = withFile(7);
    const loaded = await withSensors(
      empty,
      inert({
        readResults: async () => ({
          ...(await reader.readResults()),
          findings: {
            files: [],
            refused: [{ name: "structure", reason: "bad json" }],
          },
        }),
        rows: async () => ({ structure: "failed" }),
      }),
    );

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
    selections: new SelectionTally().standings(),
    measured: {},
    sensors: [],
  };

  it("is no tests digest when the port has none, and unreadable with the reason when it throws, never null", async () => {
    const none = await withSensors(empty, new InertSensors());
    const failed = await withSensors(
      empty,
      inert({
        readTestsHash: async () => {
          throw new Error("no git");
        },
      }),
    );

    expect(none.tests).toEqual(TestsDigest.NONE);
    expect(failed.tests?.notMeasuredReason()).toBe(
      "test reports could not be read: no git",
    );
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
        selections: new SelectionTally().standings(),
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
        selections: new SelectionTally().standings(),
        measured: {},
        sensors: [],
      },
      inert({ ...listed(["a"], ["b"]) }),
    );

    expect(loaded.split.lint).toEqual({
      shown: [record("a")],
      hidden: [record("b")],
      visible: [record("a")],
    });
  });

  it("counts shown and hidden records as the status findings", async () => {
    const counted = async (shown: string[], hidden: string[]) =>
      (
        await withSensors(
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
            selections: new SelectionTally().standings(),
            measured: {},
            sensors: [],
          },
          inert({
            ...listed(shown, hidden),
            rows: async () => ({ lint: "ran" }),
          }),
        )
      ).sensors.find((status) => status.name === "lint")?.findings;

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
    selections: new SelectionTally().standings(),
    measured: {},
    sensors: [],
  };

  const answering = (names: string[], documentOrder: string[]) =>
    inert({
      readResults: async () => ({
        findings: { files: names.map(fileOf), refused: [] },
        overlays: { files: [], refused: [] },
        documentOrder,
        standing: {},
        folders: {},
        selections: new SelectionTally().standings(),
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
