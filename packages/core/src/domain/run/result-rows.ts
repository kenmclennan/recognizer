import type { SuiteRef } from "../scan-plan.js";
import { ScanTicks } from "../scan-ticks.js";
import {
  DESCRIBE_KEY,
  describeState,
  type ResultInput,
  type ResultState,
  SCAN_KEY,
  scanState,
  sensorState,
} from "./result-state.js";

export type ResultRowSensor = {
  name: string;
  runsTests: boolean;
  scoped: boolean;
  suites?: SuiteRef[];
};

export type ResultRowTicks = Pick<
  ScanTicks,
  "describe" | "ticked" | "armed" | "suites"
>;

export type ResultRowsInput = ResultInput & {
  ticks: ResultRowTicks;
  describerRegistered: boolean;
  rowSensors: readonly ResultRowSensor[];
  modules: string[];
  added: readonly string[];
};

export type ResultRowFacts = {
  key: string;
  state: ResultState;
  tickable: boolean;
  scoped: boolean;
};

export type ResultRows = {
  rows: ResultRowFacts[];
  changed: string[];
  update: string[];
  neverRun: string | null;
  gaps: ReadonlyMap<string, string[]>;
};

export function rowTicked(
  ticks: ResultRowTicks,
  rowSensors: readonly ResultRowSensor[],
  key: string,
): boolean {
  if (key === SCAN_KEY) {
    return true;
  }

  if (key === DESCRIBE_KEY) {
    return ticks.describe;
  }

  const one = rowSensors.find(({ name }) => name === key);

  if (one?.runsTests === true) {
    return ScanTicks.sensorArmed(ticks, one);
  }

  const plain = rowSensors
    .filter(({ runsTests }) => !runsTests)
    .map(({ name }) => name);

  return (ticks.ticked ?? plain).includes(key);
}

function inScopeOrder(modules: string[], ids: Set<string>): string[] {
  return modules.filter((id) => ids.has(id));
}

function withUnscanned(modules: string[], ids: Set<string>): string[] {
  const known = new Set(modules);
  const extra = [...ids].filter((id) => !known.has(id)).sort();

  return [...inScopeOrder(modules, ids), ...extra];
}

export function resultRows(input: ResultRowsInput): ResultRows {
  const { modules, added, rowSensors } = input;
  const gaps = new Map<string, string[]>();
  const rows: ResultRowFacts[] = [
    {
      key: SCAN_KEY,
      state: scanState(input, modules, added),
      tickable: false,
      scoped: false,
    },
    ...(input.describerRegistered
      ? [
          {
            key: DESCRIBE_KEY,
            state: describeState(input, modules, gaps),
            tickable: true,
            scoped: false,
          },
        ]
      : []),
    ...rowSensors.map((one) => ({
      key: one.name,
      state: sensorState(one.name, input, modules, gaps),
      tickable: true,
      scoped: one.scoped,
    })),
  ];
  const ticked = (key: string) => rowTicked(input.ticks, rowSensors, key);
  const structure = rows[0]?.state;
  const structureIds =
    structure?.kind === "out-of-date" ? structure.modules : [];
  const wanted = new Set(structureIds);

  for (const row of rows.slice(1)) {
    if (ticked(row.key) && row.state.kind === "out-of-date") {
      for (const id of row.state.modules) {
        wanted.add(id);
      }
    }
  }

  const changed = withUnscanned(modules, new Set(structureIds));
  const never =
    changed.length > 0
      ? undefined
      : rows.find(
          (row) =>
            row.scoped && row.state.kind === "never-run" && ticked(row.key),
        );

  return {
    rows,
    changed,
    update: withUnscanned(modules, wanted),
    neverRun: never?.key ?? null,
    gaps,
  };
}
