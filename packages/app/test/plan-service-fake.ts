import {
  createPlanner,
  DescriberRef,
  type LocatedDescriber,
  NoLiveRows,
  Repository,
  Responsibilities,
  type SensorFindings,
  TestsDigest,
  type UnknownFiles,
} from "@recognizer/core";
import type {
  LineKind,
  Measured,
  PlanRequest,
  ScanPlanView,
  SensorRow,
} from "../src/scan-freshness";
import {
  type PanelInput,
  type RowSensor,
  rowSensors,
} from "../src/scan-panel-model";

export type StoredLists = { excluded?: string[]; unowned?: string[] };

export type StoredStructure = { unknownFiles?: UnknownFiles };

export type LoadedPlanData = {
  scans: Repository;
  measured: Record<string, Measured | null>;
  tests: string | null;
  describerRegistered: boolean;
  lineKinds: (id: string) => LineKind;
  sensors: SensorRow[];
  documents: Record<string, StoredLists>;
  structure: StoredStructure | null;
};

export const NO_PLAN_DATA: LoadedPlanData = {
  scans: Repository.empty,
  measured: {},
  tests: null,
  describerRegistered: false,
  lineKinds: () => "unknown",
  sensors: [],
  documents: {},
  structure: null,
};

export function planReads(data: LoadedPlanData) {
  const modules = data.scans.files.map(({ path }) => path);
  const hashes = data.scans.scannedHashes();
  const kinds = modules.map((id) => data.lineKinds(id));
  const describer = ["describer"];
  const located: LocatedDescriber = data.describerRegistered
    ? { describer: new DescriberRef(describer, "v") }
    : { describer: null };

  return {
    structure: { read: () => data.scans },
    describer: { locate: () => located },
    responsibilities: {
      read: () => {
        if (kinds.includes("unknown")) {
          throw Object.assign(new Error("responsibilities are unreadable"), {
            name: "InvalidRequest",
          });
        }

        return new Responsibilities(
          modules
            .filter((id) => data.lineKinds(id) !== "missing")
            .map((id) => [
              id,
              {
                line: "",
                sourceHash:
                  data.lineKinds(id) === "current"
                    ? (hashes.get(id) ?? "")
                    : "stale",
                describer,
                version: "v",
              },
            ]),
        );
      },
    },
    findings: {
      measuredOf: (_root: unknown, sensor: { value: string }) =>
        data.measured[sensor.value] ?? null,
      readAll: () =>
        Object.entries(data.documents).map(([name, lists]) => ({
          name,
          status: "read" as const,
          document: documentOf(name, data.scans, {
            ...(lists.excluded === undefined
              ? {}
              : { excluded: { functions: 0, files: lists.excluded } }),
            ...(lists.unowned === undefined
              ? {}
              : { unowned: { functions: 0, files: lists.unowned } }),
          }),
        })),
      readStructure: () =>
        data.structure === null
          ? null
          : documentOf("structure", data.scans, {
              ...(data.structure.unknownFiles === undefined
                ? {}
                : { unknownFiles: data.structure.unknownFiles }),
            }),
    },
    tests: {
      current: () =>
        data.tests === null ? TestsDigest.NONE : TestsDigest.of(data.tests),
    },
    sensors: { registered: () => data.sensors },
    liveRows: new NoLiveRows(),
  };
}

function documentOf(
  name: string,
  scans: Repository,
  over: Partial<SensorFindings>,
): SensorFindings {
  const { extractions } = scans;

  return {
    sensor: { name, version: "1" },
    commit: (extractions[0]?.commit ?? null) as string,
    modified: extractions.some((extraction) => extraction.modified !== false),
    settings: {},
    findings: [],
    ...over,
  };
}

export function planFromFacts(
  request: PlanRequest,
  facts: LoadedPlanData,
): Promise<ScanPlanView> {
  return createPlanner(planReads(facts))(request);
}

export function planFactsOf(
  given: PanelInput,
  sensors: RowSensor[] = rowSensors(
    given.config,
    given.installed,
    given.registeredSensors,
  ),
  stored: {
    documents?: Record<string, StoredLists>;
    structure?: StoredStructure | null;
  } = {},
): LoadedPlanData {
  return {
    scans: given.scans ?? Repository.empty,
    measured: Object.fromEntries(
      given.sensors.map(({ name, status, measured }) => [
        name,
        status === "not run" || status === "off" ? null : (measured ?? {}),
      ]),
    ),
    tests: given.tests ?? null,
    describerRegistered: given.describerRegistered,
    lineKinds: (id) => {
      const lines = given.descriptions;

      if (lines.kind === "unread" || !lines.stale.includes(id)) {
        return lines.kind === "read" && lines.described.includes(id)
          ? "current"
          : "missing";
      }

      return lines.described.includes(id) ? "out-of-date" : "missing";
    },
    sensors: sensors.map(({ name, display, runsTests, scoped, suites }) => ({
      name,
      display,
      runsTests,
      scoped,
      registered: true,
      ...(suites === undefined ? {} : { suites }),
    })),
    documents: stored.documents ?? {},
    structure: stored.structure ?? null,
  };
}
