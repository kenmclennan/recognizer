import type { ScanIntent, SuiteRef } from "./scan-plan.js";

export type TickState = "off" | "some" | "on";

export type SuiteTickEntry = { ticked: string[]; known: string[] };

export type ScanTicks = {
  describe: boolean;
  analysis?: boolean;
  ticked: string[] | null;
  armed: string[];
  onlyView: boolean;
  suites: Record<string, SuiteTickEntry>;
  folds: string[];
};

const emptySuites: Pick<ScanTicks, "suites" | "folds"> = {
  suites: {},
  folds: [],
};

function suiteIsTicked(
  suites: ScanTicks["suites"],
  sensor: string,
  suite: string,
): boolean {
  const entry = suites[sensor];

  if (entry === undefined) {
    return false;
  }

  return entry.ticked.includes(suite) || !entry.known.includes(suite);
}

function tickedSuites(
  suites: ScanTicks["suites"],
  sensor: string,
  all: string[],
): string[] {
  return all.filter((name) => suiteIsTicked(suites, sensor, name));
}

function sensorTickedSuites(
  ticks: Pick<ScanTicks, "suites" | "armed">,
  sensor: string,
  all: string[],
): string[] {
  if (ticks.armed.includes(sensor) && ticks.suites[sensor] === undefined) {
    return [...all];
  }

  return tickedSuites(ticks.suites, sensor, all);
}

function sensorTickState(
  ticks: Pick<ScanTicks, "suites" | "armed">,
  sensor: string,
  all: string[],
): TickState {
  const ticked = sensorTickedSuites(ticks, sensor, all);

  if (!ticks.armed.includes(sensor) || ticked.length === 0) {
    return "off";
  }

  return ticked.length === all.length ? "on" : "some";
}

function withSuites(
  ticks: ScanTicks,
  sensor: string,
  ticked: string[],
  all: string[],
): ScanTicks {
  return {
    ...ticks,
    suites: { ...ticks.suites, [sensor]: { ticked, known: [...all] } },
  };
}

function afterSensorTick(
  ticks: ScanTicks,
  sensor: string,
  all: string[],
): ScanTicks {
  if (sensorTickState(ticks, sensor, all) !== "off") {
    return withSuites(
      { ...ticks, armed: ticks.armed.filter((name) => name !== sensor) },
      sensor,
      [],
      all,
    );
  }

  return withSuites(
    {
      ...ticks,
      armed: [...ticks.armed.filter((name) => name !== sensor), sensor],
    },
    sensor,
    [...all],
    all,
  );
}

function afterSuiteTick(
  ticks: ScanTicks,
  sensor: string,
  suite: string,
  ticked: boolean,
  all: string[],
): ScanTicks {
  const current = ticks.armed.includes(sensor)
    ? sensorTickedSuites(ticks, sensor, all).filter((name) => name !== suite)
    : [];
  const next = ticked ? [...current, suite] : current;
  const order = all.filter((name) => next.includes(name));
  const written = withSuites(ticks, sensor, order, all);
  const others = ticks.armed.filter((name) => name !== sensor);

  return {
    ...written,
    armed: order.length === 0 ? others : [...others, sensor],
  };
}

function afterPanelOpen(ticks: ScanTicks): ScanTicks {
  return ticks.folds.length === 0 ? ticks : { ...ticks, folds: [] };
}

function visibleSuiteTicks(
  ticks: Pick<ScanTicks, "suites" | "armed">,
  sensor: string,
  all: string[],
): string[] {
  return ticks.armed.includes(sensor)
    ? sensorTickedSuites(ticks, sensor, all)
    : [];
}

function afterFoldToggle(ticks: ScanTicks, sensor: string): ScanTicks {
  return {
    ...ticks,
    folds: ticks.folds.includes(sensor)
      ? ticks.folds.filter((name) => name !== sensor)
      : [...ticks.folds, sensor],
  };
}

function suitePlan(
  ticks: Pick<ScanTicks, "suites">,
  sensors: { name: string; suites?: SuiteRef[] }[],
  armed: string[],
): { sense: string[]; suites: Record<string, string[]> } {
  const suites: Record<string, string[]> = {};
  const sense: string[] = [];

  for (const sensor of sensors) {
    const names = (sensor.suites ?? []).map(({ name }) => name);

    if (names.length === 0) {
      if (armed.includes(sensor.name)) {
        sense.push(sensor.name);
      }

      continue;
    }

    const ticked = sensorTickedSuites(
      { suites: ticks.suites, armed },
      sensor.name,
      names,
    );

    if (armed.includes(sensor.name) && ticked.length > 0) {
      sense.push(sensor.name);
      suites[sensor.name] = ticked;
    }
  }

  return { sense, suites };
}

function sensorArmed(
  ticks: Pick<ScanTicks, "suites" | "armed">,
  sensor: { name: string; suites?: SuiteRef[] },
): boolean {
  const names = (sensor.suites ?? []).map(({ name }) => name);

  return names.length === 0
    ? ticks.armed.includes(sensor.name)
    : sensorTickState(ticks, sensor.name, names) !== "off";
}

function onlyArmed(
  plan: ScanIntent,
  armed: string[],
  testing: string[],
): ScanIntent {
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

export type TickChange =
  | { kind: "describe"; ticked: boolean }
  | { kind: "analysis"; ticked: boolean }
  | { kind: "onlyView"; on: boolean }
  | { kind: "fold"; sensor: string }
  | { kind: "open" }
  | { kind: "sensor"; sensor: string; ticked: boolean; suites: string[] }
  | {
      kind: "suite";
      sensor: string;
      suite: string;
      ticked: boolean;
      suites: string[];
    }
  | { kind: "plain"; sensor: string; ticked: boolean; plain: string[] };

function afterTickChange(ticks: ScanTicks, change: TickChange): ScanTicks {
  switch (change.kind) {
    case "describe":
      return { ...ticks, describe: change.ticked };
    case "analysis":
      return ticks;
    case "onlyView":
      return { ...ticks, onlyView: change.on };
    case "fold":
      return afterFoldToggle(ticks, change.sensor);
    case "open":
      return afterPanelOpen(ticks);
    case "suite":
      return afterSuiteTick(
        ticks,
        change.sensor,
        change.suite,
        change.ticked,
        change.suites,
      );
    case "sensor": {
      if (change.suites.length > 0) {
        return afterSensorTick(ticks, change.sensor, change.suites);
      }

      const armed = ticks.armed.filter((one) => one !== change.sensor);

      return {
        ...ticks,
        armed: change.ticked ? [...armed, change.sensor] : armed,
      };
    }
    case "plain": {
      const rest = (ticks.ticked ?? change.plain).filter(
        (one) => one !== change.sensor,
      );

      return {
        ...ticks,
        ticked: change.ticked ? [...rest, change.sensor] : rest,
      };
    }
  }
}

function afterTickChanges(ticks: ScanTicks, changes: TickChange[]): ScanTicks {
  return changes.reduce(afterTickChange, ticks);
}

export const ScanTicks = {
  emptySuites,
  suiteIsTicked,
  tickedSuites,
  sensorTickedSuites,
  sensorTickState,
  afterSensorTick,
  afterSuiteTick,
  afterPanelOpen,
  visibleSuiteTicks,
  afterFoldToggle,
  suitePlan,
  sensorArmed,
  onlyArmed,
  afterTickChange,
  afterTickChanges,
};
