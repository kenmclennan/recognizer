import {
  DESCRIBE_KEY,
  type ResultInput,
  type ResultState,
  ResultStates,
  SCAN_KEY,
} from "./result-state.value-object.js";
import type { SuiteRef } from "./scan-plan.value-object.js";
import { type ScanTicks, TickSelection } from "./scan-ticks.value-object.js";

export type ResultRowSensor = {
  readonly name: string;
  readonly runsTests: boolean;
  readonly scoped: boolean;
  readonly suites?: readonly SuiteRef[];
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
  readonly key: string;
  readonly state: ResultState;
  readonly tickable: boolean;
  readonly scoped: boolean;
};

export type ResultRows = {
  readonly rows: readonly ResultRowFacts[];
  readonly changed: readonly string[];
  readonly update: readonly string[];
  readonly neverRun: string | null;
  readonly gaps: ReadonlyMap<string, string[]>;
};

export class TickedRows {
  private constructor(
    private readonly ticks: ResultRowTicks,
    private readonly rowSensors: readonly ResultRowSensor[],
  ) {}

  static of(
    ticks: ResultRowTicks,
    rowSensors: readonly ResultRowSensor[],
  ): TickedRows {
    return new TickedRows(ticks, rowSensors);
  }

  ticked(key: string): boolean {
    const { ticks, rowSensors } = this;

    if (key === SCAN_KEY) {
      return true;
    }

    if (key === DESCRIBE_KEY) {
      return ticks.describe;
    }

    const one = rowSensors.find(({ name }) => name === key);

    if (one?.runsTests === true) {
      return TickSelection.of({ onlyView: false, folds: [], ...ticks }).arms(
        one,
      );
    }

    const plain = rowSensors
      .filter(({ runsTests }) => !runsTests)
      .map(({ name }) => name);

    return (ticks.ticked ?? plain).includes(key);
  }
}

export class ResultRowRules {
  private constructor(private readonly input: ResultRowsInput) {}

  static of(input: ResultRowsInput): ResultRowRules {
    return new ResultRowRules(input);
  }

  private inScopeOrder(modules: string[], ids: Set<string>): string[] {
    return modules.filter((id) => ids.has(id));
  }

  private withUnscanned(modules: string[], ids: Set<string>): string[] {
    const known = new Set(modules);
    const extra = [...ids].filter((id) => !known.has(id)).sort();

    return [...this.inScopeOrder(modules, ids), ...extra];
  }

  rows(): ResultRows {
    const { input } = this;
    const { modules, added, rowSensors } = input;
    const gaps = new Map<string, string[]>();
    const rows: ResultRowFacts[] = [
      {
        key: SCAN_KEY,
        state: ResultStates.of(input).scanState(modules, added),
        tickable: false,
        scoped: false,
      },
      ...(input.describerRegistered
        ? [
            {
              key: DESCRIBE_KEY,
              state: ResultStates.of(input).describeState(modules, gaps),
              tickable: true,
              scoped: false,
            },
          ]
        : []),
      ...rowSensors.map((one) => ({
        key: one.name,
        state: ResultStates.of(input).sensorState(one.name, modules, gaps),
        tickable: true,
        scoped: one.scoped,
      })),
    ];
    const tickedRows = TickedRows.of(input.ticks, rowSensors);
    const ticked = (key: string) => tickedRows.ticked(key);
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

    const changed = this.withUnscanned(modules, new Set(structureIds));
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
      update: this.withUnscanned(modules, wanted),
      neverRun: never?.key ?? null,
      gaps,
    };
  }
}
