import { ScanTicks } from "./scan-ticks.js";

export type SuiteRef = { name: string; language: string };

export type ScanIntent = {
  describe: boolean;
  describeAll: boolean;
  analysis?: boolean;
  sense: string[];
  modules: string[] | null;
  suites?: Record<string, string[]>;
};

export type SensorRow = {
  name: string;
  display: string;
  runsTests: boolean;
  scoped: boolean;
  registered: boolean;
  suites?: SuiteRef[];
};

export type PlanRow = Pick<SensorRow, "name" | "runsTests" | "suites"> & {
  display?: string;
  scoped?: boolean;
  registered?: boolean;
};

export type LineKind = "current" | "out-of-date" | "missing" | "unknown";

export type Measured = { inputs?: Record<string, string>; tests?: string };

function tickedPhases(
  ticks: ScanTicks,
  every: PlanRow[],
): {
  describe: boolean;
  sense: string[];
  suites: Record<string, string[]>;
  dropped: string[];
} {
  const rows = every.filter(({ registered }) => registered !== false);
  const testing = rows
    .filter(({ runsTests }) => runsTests)
    .map(({ name }) => name);
  const plain = rows
    .filter(({ runsTests }) => !runsTests)
    .map(({ name }) => name);
  const wanted = ticks.ticked ?? plain;
  const known = [...plain, ...testing];
  const planned = ScanTicks.suitePlan(
    ticks,
    rows.filter(({ runsTests }) => runsTests),
    ticks.armed,
  );

  return {
    describe: ticks.describe,
    sense: [
      ...wanted.filter((name) => plain.includes(name)),
      ...testing.filter((name) => planned.sense.includes(name)),
    ],
    suites: planned.suites,
    dropped: wanted.filter((name) => !known.includes(name)),
  };
}

function suitesForSense(
  sense: string[],
  suites: Record<string, string[]>,
): Record<string, string[]> | undefined {
  const sensed = Object.fromEntries(
    Object.entries(suites).filter(
      ([name, names]) => sense.includes(name) && names.length > 0,
    ),
  );

  return Object.keys(sensed).length > 0 ? sensed : undefined;
}

export const ScanIntent = { tickedPhases, suitesForSense };
