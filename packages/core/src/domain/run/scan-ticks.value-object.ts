import { PluginName } from "../shared/plugin-name.value-object.js";
import {
  type PlanRow,
  type ScanIntent,
  type SuiteRef,
  TickedPhases,
} from "./scan-plan.value-object.js";

export type TickState = "off" | "some" | "on";

export type SuiteTickEntry = {
  readonly ticked: readonly string[];
  readonly known: readonly string[];
};

export type ScanTicks = {
  readonly describe: boolean;
  readonly ticked: readonly string[] | null;
  readonly armed: readonly string[];
  readonly onlyView: boolean;
  readonly suites: Readonly<Record<string, SuiteTickEntry>>;
  readonly folds: readonly string[];
};

export type TickChange =
  | { readonly kind: "describe"; readonly ticked: boolean }
  | { readonly kind: "onlyView"; readonly on: boolean }
  | { readonly kind: "fold"; readonly sensor: string }
  | { readonly kind: "open" }
  | {
      readonly kind: "sensor";
      readonly sensor: string;
      readonly ticked: boolean;
      readonly suites: readonly string[];
    }
  | {
      readonly kind: "suite";
      readonly sensor: string;
      readonly suite: string;
      readonly ticked: boolean;
      readonly suites: readonly string[];
    }
  | {
      readonly kind: "plain";
      readonly sensor: string;
      readonly ticked: boolean;
      readonly plain: readonly string[];
    };

export type SuitedSensor = {
  readonly name: string;
  readonly suites?: readonly SuiteRef[];
};

export class TickSelection {
  static readonly EMPTY_SUITES: Pick<ScanTicks, "suites" | "folds"> = {
    suites: {},
    folds: [],
  };

  private constructor(readonly ticks: ScanTicks) {}

  static of(ticks: ScanTicks): TickSelection {
    return new TickSelection(ticks);
  }

  tickedSuites(sensor: PluginName, all: readonly string[]): string[] {
    const name = sensor.value;

    if (
      this.ticks.armed.includes(name) &&
      this.ticks.suites[name] === undefined
    ) {
      return [...all];
    }

    return all.filter((suite) => this.entryTicks(sensor, suite));
  }

  tickState(sensor: PluginName, all: readonly string[]): TickState {
    const ticked = this.tickedSuites(sensor, all);

    if (!this.ticks.armed.includes(sensor.value) || ticked.length === 0) {
      return "off";
    }

    return ticked.length === all.length ? "on" : "some";
  }

  visibleSuites(sensor: PluginName, all: readonly string[]): string[] {
    return this.ticks.armed.includes(sensor.value)
      ? this.tickedSuites(sensor, all)
      : [];
  }

  arms(row: SuitedSensor): boolean {
    const names = (row.suites ?? []).map(({ name }) => name);
    const sensor = PluginName.parse(row.name);

    if (names.length === 0 || sensor === null) {
      return this.ticks.armed.includes(row.name);
    }

    return this.tickState(sensor, names) !== "off";
  }

  suitePlan(sensors: SuitedSensor[]): {
    sense: string[];
    suites: Record<string, string[]>;
  } {
    const suites: Record<string, string[]> = {};
    const sense: string[] = [];
    const armed = this.ticks.armed;

    for (const row of sensors) {
      const names = (row.suites ?? []).map(({ name }) => name);
      const sensor = PluginName.parse(row.name);

      if (names.length === 0 || sensor === null) {
        if (armed.includes(row.name)) {
          sense.push(row.name);
        }

        continue;
      }

      const ticked = this.tickedSuites(sensor, names);

      if (armed.includes(row.name) && ticked.length > 0) {
        sense.push(row.name);
        suites[row.name] = ticked;
      }
    }

    return { sense, suites };
  }

  phases(every: readonly PlanRow[]): TickedPhases {
    const rows = every.filter(({ registered }) => registered !== false);
    const testing = rows
      .filter(({ runsTests }) => runsTests)
      .map(({ name }) => name);
    const plain = rows
      .filter(({ runsTests }) => !runsTests)
      .map(({ name }) => name);
    const wanted = this.ticks.ticked ?? plain;
    const known = [...plain, ...testing];
    const planned = this.suitePlan(rows.filter(({ runsTests }) => runsTests));

    return new TickedPhases(
      this.ticks.describe,
      [
        ...wanted.filter((name) => plain.includes(name)),
        ...testing.filter((name) => planned.sense.includes(name)),
      ],
      planned.suites,
      wanted.filter((name) => !known.includes(name)),
    );
  }

  onlyArmed(plan: ScanIntent, testing: string[]): ScanIntent {
    const armed = this.ticks.armed;
    const dropped = (name: string) =>
      testing.includes(name) && !armed.includes(name);
    const suites = plan.suites;

    return {
      ...plan,
      sense: plan.sense.filter((name) => !dropped(name)),
      ...(suites === undefined
        ? {}
        : {
            suites: Object.fromEntries(
              Object.entries(suites).filter(([name]) => !dropped(name)),
            ),
          }),
    };
  }

  afterChanges(changes: TickChange[]): TickSelection {
    return changes.reduce<TickSelection>(
      (selection, change) => selection.afterChange(change),
      this,
    );
  }

  afterChange(change: TickChange): TickSelection {
    const ticks = this.ticks;

    switch (change.kind) {
      case "describe":
        return new TickSelection({ ...ticks, describe: change.ticked });
      case "onlyView":
        return new TickSelection({ ...ticks, onlyView: change.on });
      case "open":
        return this.afterPanelOpen();
      case "fold":
        return this.named(change.sensor, (sensor) =>
          this.afterFoldToggle(sensor),
        );
      case "suite":
        return this.named(change.sensor, (sensor) =>
          this.afterSuiteTick(
            sensor,
            change.suite,
            change.ticked,
            change.suites,
          ),
        );
      case "sensor": {
        if (change.suites.length > 0) {
          return this.named(change.sensor, (sensor) =>
            this.afterSensorTick(sensor, change.suites),
          );
        }

        const armed = ticks.armed.filter((one) => one !== change.sensor);

        return new TickSelection({
          ...ticks,
          armed: change.ticked ? [...armed, change.sensor] : armed,
        });
      }
      case "plain": {
        const rest = (ticks.ticked ?? change.plain).filter(
          (one) => one !== change.sensor,
        );

        return new TickSelection({
          ...ticks,
          ticked: change.ticked ? [...rest, change.sensor] : rest,
        });
      }
    }
  }

  private named(
    text: string,
    change: (sensor: PluginName) => TickSelection,
  ): TickSelection {
    const sensor = PluginName.parse(text);

    return sensor === null ? this : change(sensor);
  }

  private entryTicks(sensor: PluginName, suite: string): boolean {
    const entry = this.ticks.suites[sensor.value];

    if (entry === undefined) {
      return false;
    }

    return entry.ticked.includes(suite) || !entry.known.includes(suite);
  }

  private withSuites(
    ticks: ScanTicks,
    sensor: PluginName,
    ticked: string[],
    all: readonly string[],
  ): ScanTicks {
    return {
      ...ticks,
      suites: { ...ticks.suites, [sensor.value]: { ticked, known: [...all] } },
    };
  }

  private afterSensorTick(
    sensor: PluginName,
    all: readonly string[],
  ): TickSelection {
    const ticks = this.ticks;
    const others = ticks.armed.filter((name) => name !== sensor.value);

    if (this.tickState(sensor, all) !== "off") {
      return new TickSelection(
        this.withSuites({ ...ticks, armed: others }, sensor, [], all),
      );
    }

    return new TickSelection(
      this.withSuites(
        { ...ticks, armed: [...others, sensor.value] },
        sensor,
        [...all],
        all,
      ),
    );
  }

  private afterSuiteTick(
    sensor: PluginName,
    suite: string,
    ticked: boolean,
    all: readonly string[],
  ): TickSelection {
    const ticks = this.ticks;
    const current = ticks.armed.includes(sensor.value)
      ? this.tickedSuites(sensor, all).filter((name) => name !== suite)
      : [];
    const next = ticked ? [...current, suite] : current;
    const order = all.filter((name) => next.includes(name));
    const written = this.withSuites(ticks, sensor, order, all);
    const others = ticks.armed.filter((name) => name !== sensor.value);

    return new TickSelection({
      ...written,
      armed: order.length === 0 ? others : [...others, sensor.value],
    });
  }

  private afterPanelOpen(): TickSelection {
    return this.ticks.folds.length === 0
      ? this
      : new TickSelection({ ...this.ticks, folds: [] });
  }

  private afterFoldToggle(sensor: PluginName): TickSelection {
    const folds = this.ticks.folds;

    return new TickSelection({
      ...this.ticks,
      folds: folds.includes(sensor.value)
        ? folds.filter((name) => name !== sensor.value)
        : [...folds, sensor.value],
    });
  }
}
