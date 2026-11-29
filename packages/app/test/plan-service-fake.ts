import {
  createPlanner,
  type LocatedDescriber,
  Repository,
  type Responsibility,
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

export type LoadedPlanData = {
  scans: Repository;
  measured: Record<string, Measured | null>;
  tests: string | null;
  describerRegistered: boolean;
  lineKinds: (id: string) => LineKind;
  sensors: SensorRow[];
};

export const NO_PLAN_DATA: LoadedPlanData = {
  scans: Repository.empty,
  measured: {},
  tests: null,
  describerRegistered: false,
  lineKinds: () => "unknown",
  sensors: [],
};

export function planReads(data: LoadedPlanData) {
  const modules = data.scans.files.map(({ path }) => path);
  const hashes = data.scans.scannedHashes();
  const kinds = modules.map((id) => data.lineKinds(id));
  const describer = ["describer"];
  const located: LocatedDescriber = data.describerRegistered
    ? { describer: { describerRef: true, command: describer, version: "v" } }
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

        return {
          get: (id: string): Responsibility | undefined => {
            const kind = data.lineKinds(id);

            return kind === "missing"
              ? undefined
              : {
                  line: "",
                  sourceHash:
                    kind === "current" ? (hashes.get(id) ?? "") : "stale",
                  describer,
                  version: "v",
                };
          },
        };
      },
    },
    findings: {
      measuredOf: (_root: string, sensor: string) =>
        data.measured[sensor] ?? null,
    },
    tests: { current: () => data.tests },
    sensors: { registered: () => data.sensors },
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
    lineKinds: (id) => given.lines.of(id).kind,
    sensors: sensors.map(({ name, display, runsTests, scoped, suites }) => ({
      name,
      display,
      runsTests,
      scoped,
      registered: true,
      ...(suites === undefined ? {} : { suites }),
    })),
  };
}
