import {
  Age,
  type DescribeAsk,
  type DescribeHalt,
  type DescriptionLines,
  type Diagnosis,
  type DocumentFreshness,
  PluginName,
  type Repository,
  SuiteFold,
  type SuiteRunning,
  type TestsDigest,
  TickSelection,
} from "@recognizer/core";
import type {
  ConfigWire,
  PlanRequest,
  ScanIntent,
  ScanPlanView,
  ScanTicks,
  SuiteRef,
  TickState,
} from "recognizer";
import {
  type EstimateAnswer,
  type EstimateRequest,
  estimateLine,
  type PlannedWork,
  type ScanEstimate,
} from "./estimate-text";
import { scopeCaption } from "./findings-scope";
import type { ScanState } from "./footer-scan";
import {
  type FreshnessModel,
  type ResultState,
  SCAN_KEY,
  type StateText,
  StructureChanges,
  scopeAdded,
  scopedIds,
  scopeModules,
  stateText,
  wordFreshness,
} from "./freshness-text";
import {
  DESCRIBE_KEY,
  type PlannedRun,
  plannedRun,
  type ResultsMode,
} from "./scan-freshness";
import {
  type DescribeAskText,
  describeAskText,
  describeStopText,
  type PluginProgress,
} from "./scan-progress";
import { type RunInput, type RunModel, runModel } from "./scan-run-model";
import { type ScanWhy, whyOf } from "./scan-why";
import type { InstalledSensors, SensorStatus } from "./sensor-run";
import {
  lookedFold,
  lookedState,
  type SuiteRowModel,
  type SuiteTone,
} from "./suite-look";

export type RunState = {
  running: readonly string[];
  started: string | null;
  failures: Record<string, string>;
  diagnoses: Record<string, Diagnosis>;
  ranAt: Record<string, number>;
};

export const NO_RUN: RunState = {
  running: [],
  started: null,
  failures: {},
  diagnoses: {},
  ranAt: {},
};

export type { ScanTicks, SuiteRef };
export { DESCRIBE_KEY };

export type ScanPlan = ScanIntent;

export type PanelView = { name: string | null; modules: string[] };

export type RowSensor = {
  name: string;
  display: string;
  title: string;
  runsTests: boolean;
  scoped: boolean;
  workVerb?: string | null;
  suites?: SuiteRef[];
};

export type PanelInput = {
  scan: ScanState;
  config: ConfigWire | null;
  configProblem?: string | null;
  registeredSensors: string[];
  describerRegistered: boolean;
  sensors: SensorStatus[];
  lines: { modules: string[] };
  descriptions: DescriptionLines;
  ticks: ScanTicks;
  view?: PanelView | null;
  mode?: ResultsMode;
  runMode?: ResultsMode;
  scans?: Repository;
  run: RunState;
  scanning: boolean;
  external?: boolean;
  progressText?: string | null;
  describeProgress?: { entries: number; total: number } | null;
  describeStop?: DescribeHalt | null;
  describeAsk?: DescribeAsk | null;
  describeSkipped?: boolean;
  sensorProgress?: PluginProgress | null;
  extracting?: boolean;
  runModules?: number;
  now: number;
  installed: InstalledSensors | null;
  freshness?: Record<string, DocumentFreshness>;
  runView?: RunInput | null;
  estimate?: EstimateAnswer | null;
  estimateFailed?: boolean;
  work?: Record<string, PlannedWork>;
  workUnavailable?: Record<string, string>;
  plan?: PlanAnswer | null;
  tests?: TestsDigest | null;
};

export type PlanAnswer = { view: ScanPlanView; settled: boolean };

const NO_PLAN: ScanPlanView = {
  intent: {
    describe: false,
    describeAll: false,
    sense: [],
    modules: null,
  },
  dropped: [],
  modules: 0,
  idle: true,
  work: {},
  gaps: {},
  never: [],
  missed: [],
};

function effectiveInput(given: PanelInput): PanelInput {
  return {
    ...given,
    ticks: effectiveTicks(given.ticks, given.describerRegistered),
  };
}

export function planRequestOf(given: PanelInput): PlanRequest {
  const input = effectiveInput(given);

  return {
    repository: ".",
    mode: input.mode ?? "bring",
    ticks: input.ticks,
    scope: scopedIds(input),
    changed: StructureChanges.of(input).within(
      scopeModules(input),
      scopeAdded(input),
    ),
    added: scopeAdded(input),
  };
}

export type ScanRow = {
  key: string;
  name: string;
  tickable: boolean;
  ticked: boolean;
  disabled: boolean;
  state: ResultState;
  text: StateText;
  note: string | null;
  why: ScanWhy | null;
  title: string;
  stateTitle: string;
  tick: TickState;
  tone: SuiteTone | null;
  fold: FoldModel | null;
  reason?: string;
};

export type FoldModel = {
  open: boolean;
  suites: SuiteRowModel[];
};

export type ReportRow = {
  name: string;
  chip: string;
  commit: string;
  stale: boolean;
};

export type ScanPanelModel = {
  header: { text: string; moved: string | null };
  scope: {
    caption: string;
    on: boolean;
    disabled: boolean;
    canvasEmpty: boolean;
  } | null;
  freshness: FreshnessModel;
  summary: FreshnessModel["summary"];
  run: RunModel | null;
  rows: ScanRow[];
  reports: ReportRow[];
  button: {
    scanning: boolean;
    label: string;
    disabled: boolean;
    stop?: boolean;
  };
  mode: FreshnessModel["action"]["mode"];
  planned: PlannedRun | null;
  pending: boolean;
  mark: boolean;
  confirm: DescribeAskText | null;
  estimate: ScanEstimate | null;
  estimateRequest: EstimateRequest | null;
};

const DESCRIBE_TITLE =
  "Writes one line per file saying what it is responsible for.";

export function registeredDespiteError(names: readonly string[]): ConfigWire {
  return {
    sensors: Object.fromEntries(
      names.map((name) => [name, { command: [name] }]),
    ),
  };
}

function titleFor(one: {
  display: string;
  description: string;
  expansion?: string;
}): string {
  const text = one.description === "" ? one.display : one.description;

  return one.expansion === undefined ? text : `${one.expansion} ${text}`;
}

function suitesOf(config: ConfigWire | null): SuiteRef[] {
  return (config?.tests ?? []).map(({ name, language }) => ({
    name,
    language,
  }));
}

export function keepLastGoodSensors(
  previous: InstalledSensors | null,
  next: InstalledSensors,
): InstalledSensors {
  return next.status !== "ok" && previous?.status === "ok" ? previous : next;
}

export function rowSensors(
  parsed: ConfigWire | null,
  installed: InstalledSensors | null,
  registered: string[],
): RowSensor[] {
  const rows: RowSensor[] = [];
  const suites = suitesOf(parsed);

  if (installed?.status === "ok") {
    const listed = installed.sensors.filter(({ listed }) => listed);

    for (const one of listed) {
      rows.push({
        name: one.name,
        display: one.display,
        title: titleFor(one),
        runsTests: one.runsTests,
        scoped: one.scoped,
        workVerb: one.plannedWork?.verb ?? null,
        ...(one.runsTests && suites.length > 0 ? { suites } : {}),
      });
    }
  }

  const known = new Set(
    installed?.status === "ok" ? installed.sensors.map(({ name }) => name) : [],
  );

  for (const name of registered) {
    if (!known.has(name)) {
      rows.push({
        name,
        display: name,
        title: name,
        runsTests: false,
        scoped: false,
        workVerb: null,
      });
    }
  }

  return rows;
}

export function effectiveTicks(
  ticks: ScanTicks,
  describerIsRegistered: boolean,
): ScanTicks {
  return { ...ticks, describe: ticks.describe && describerIsRegistered };
}

export function functionCount(scans: Repository, ids: string[] | null): number {
  const wanted = ids === null ? null : new Set(ids);
  let count = 0;

  for (const file of scans.files) {
    if (wanted !== null && !wanted.has(file.path)) {
      continue;
    }

    for (const member of file.members) {
      if (member.kind === "function") {
        count += 1;
      } else if (member.kind === "class") {
        count += member.methods?.length ?? 0;
      }
    }
  }

  return count;
}

function whyFor(name: string, input: PanelInput): ScanWhy | null {
  if (input.scanning && input.run.running.includes(name)) {
    return null;
  }

  if (input.run.failures[name] !== undefined) {
    const refusal = input.run.diagnoses[name];

    return refusal === undefined ? null : whyOf(refusal);
  }

  const status = input.sensors.find((one) => one.name === name);

  if (status?.refusal !== undefined) {
    return status.refusal.diagnosis === undefined
      ? null
      : whyOf(status.refusal.diagnosis);
  }

  if (
    (status?.status === "ran" || status?.status === "stale") &&
    status.diagnosis !== undefined
  ) {
    return whyOf(status.diagnosis);
  }

  return null;
}

function stoppedNote(name: string, input: PanelInput): string | null {
  const status = input.sensors.find((one) => one.name === name);

  if (
    (status?.status !== "ran" && status?.status !== "stale") ||
    status.stopped === undefined
  ) {
    return null;
  }

  const { measured, total } = status.stopped;

  return measured > 0
    ? `stopped, ${measured} of ${total} functions measured`
    : "stopped, nothing measured";
}

function reportRows(sensors: SensorStatus[], now: number): ReportRow[] {
  return sensors
    .filter((one) => one.reported !== undefined)
    .map((one) => {
      const { at, commit } = one.reported as { at: string; commit: string };
      const when = Date.parse(at);

      return {
        name: one.name,
        chip: Number.isNaN(when)
          ? "reported"
          : `reported ${new Age(when, now).text()}`,
        commit: commit.slice(0, 7),
        stale: one.status === "stale",
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function movedText(input: PanelInput): string | null {
  const moved = input.scan.changes.moved;

  if (moved === null) {
    return null;
  }

  return moved.branch === null
    ? `Now at ${moved.commit}`
    : `Now on ${moved.branch} at ${moved.commit}`;
}

function header(
  input: PanelInput,
  run: RunModel | null,
): ScanPanelModel["header"] {
  if (run?.active === true) {
    return { text: run.subtitle, moved: null };
  }

  if (input.scanning) {
    return { text: input.progressText ?? "Scanning\u2026", moved: null };
  }

  return {
    text: `Ran ${new Age(input.scan.scannedAt, input.now).text()}`,
    moved: movedText(input),
  };
}

export function plannedMsOf(
  parts: readonly { key: string; ms: number | null }[],
): Record<string, number> {
  const planned: Record<string, number> = {};

  for (const { key, ms } of parts) {
    if (ms !== null) {
      planned[key] = ms;
    }
  }

  return planned;
}

export function scanPanel(given: PanelInput): ScanPanelModel {
  const sensors = rowSensors(
    given.config,
    given.installed,
    given.registeredSensors,
  );
  const input: PanelInput = {
    ...given,
    ticks: effectiveTicks(given.ticks, given.describerRegistered),
  };
  const freshness = wordFreshness(input, sensors);

  if (input.installed === null) {
    return {
      header: header(input, null),
      scope: null,
      freshness,
      summary: freshness.summary,
      run: null,
      rows: [],
      reports: [],
      button: {
        scanning: input.scanning && input.external !== true,
        label: input.scanning ? "Running" : "Run",
        disabled: input.scanning,
      },
      mode: runningMode(input, freshness.action.mode),
      planned: null,
      pending: true,
      mark: panelMark(input),
      confirm: null,
      estimate: null,
      estimateRequest: null,
    };
  }

  const unplanned = plannedRun(
    freshness,
    input.mode ?? "bring",
    input.plan?.view ?? NO_PLAN,
    sensors,
  );
  const estimateRequest: EstimateRequest = {
    intent: {
      describe: unplanned.plan.describe,
      sense: unplanned.plan.sense,
    },
    planWork: unplanned.work,
    parts: freshness.rows.map((row) => ({
      key: row.key,
      name: row.name,
      runsTests:
        sensors.find((one) => one.name === row.key)?.runsTests === true,
      scoped: sensors.find((one) => one.name === row.key)?.scoped === true,
      workVerb: sensors.find((one) => one.name === row.key)?.workVerb ?? null,
    })),
    work: input.work ?? {},
  };
  const unavailable = input.workUnavailable ?? {};
  const estimated = input.estimate ?? null;
  const answered =
    estimated === null
      ? null
      : {
          ...estimated,
          parts: estimated.parts.map((part) => {
            const reason = unavailable[part.key];

            return reason === undefined
              ? part
              : { ...part, ms: null, basis: `estimate unavailable: ${reason}` };
          }),
        };
  const planned: PlannedRun = {
    ...unplanned,
    plannedMs: plannedMsOf(answered?.parts ?? []),
  };
  const titles = new Map<string, string>([
    [DESCRIBE_KEY, DESCRIBE_TITLE],
    ...sensors.map((one): [string, string] => [one.name, one.title]),
  ]);

  const tickedKeys = new Set(
    freshness.rows
      .filter((row) => row.key !== SCAN_KEY && freshness.ticked(row.key))
      .map((row) => row.key),
  );
  const displayOf = (name: string): string =>
    freshness.rows.find((row) => row.key === name)?.name ?? name;
  const run = runModel(
    input.runView == null
      ? null
      : {
          ...input.runView,
          display: displayOf,
        },
    tickedKeys,
    new Set([...tickedKeys].filter((key) => key !== DESCRIBE_KEY)),
    input.now,
  );
  const locked = input.scanning || run?.active === true;
  const sensorSettingsError = input.configProblem ?? null;

  const progress =
    input.runView?.progress.sensorProgress ?? input.sensorProgress;
  const sensing = input.runView?.progress.sensing ?? null;

  const rows: ScanRow[] = freshness.rows
    .filter((row) => row.key !== SCAN_KEY)
    .map((row) => {
      const sensor = sensors.find((one) => one.name === row.key);
      const names = (sensor?.suites ?? []).map(({ name }) => name);
      const foldable = sensor?.runsTests === true && names.length > 0;
      const full = stateText(row.state, input.now);
      const note =
        row.key === DESCRIBE_KEY
          ? input.describeStop != null
            ? describeStopText(input.describeStop)
            : input.describeSkipped === true
              ? "skipped this scan"
              : null
          : stoppedNote(row.key, input);
      const why = row.key === DESCRIBE_KEY ? null : whyFor(row.key, input);
      const failedReason = input.sensors.find((one) => one.name === row.key);
      const notMeasured =
        row.state.kind === "not-measured" ? row.state.reason : null;
      const titled = [
        full.text,
        ...(notMeasured === null ? [] : [notMeasured]),
        ...(failedReason?.status === "failed" &&
        failedReason.reason !== undefined
          ? [failedReason.reason]
          : []),
        ...(why === null
          ? []
          : [why.segments.map(({ text }) => text).join("")]),
        ...(note === null ? [] : [note]),
      ].join(": ");
      const base = {
        key: row.key,
        name: row.name,
        tickable: row.tickable,
        disabled: locked,
        state: row.state,
        note,
        why,
        title: titles.get(row.key) ?? row.name,
      };

      if (
        foldable &&
        sensor !== undefined &&
        row.state.kind !== "checking" &&
        row.state.kind !== "failed" &&
        row.state.kind !== "not-measured" &&
        sensorSettingsError === null
      ) {
        const ticked = TickSelection.of(input.ticks).tickedSuites(
          PluginName.of(row.key),
          names,
        );
        const results = input.sensors.find(
          (one) => one.name === row.key,
        )?.suites;
        const live =
          (input.scanning || run?.active === true) &&
          progress != null &&
          progress.name === row.key &&
          (sensing === null || sensing === row.key)
            ? runningOf(progress, names)
            : null;
        const suiteFold = new SuiteFold({
          suites: sensor.suites ?? [],
          results,
          running: live,
          now: input.now,
        });
        const fold = suiteFold.fold({
          ticked,
          tests: input.config?.tests ?? [],
          files: input.lines.modules,
          measured:
            input.sensors.find((one) => one.name === row.key)?.measured !==
            undefined,
          freshness: input.freshness?.[row.key],
        });
        const summary = lookedFold(fold.summary);
        const tick = TickSelection.of(input.ticks).tickState(
          PluginName.of(row.key),
          names,
        );
        const behind =
          row.state.kind === "out-of-date" && summary.tone === "ok";

        return {
          ...base,
          ticked: tick === "on",
          tick,
          tone: behind ? null : summary.tone,
          text: behind ? full : { icon: summary.icon, text: summary.text },
          stateTitle: behind ? titled : `${summary.text}`,
          fold: {
            open: input.ticks.folds.includes(row.key),
            suites: suiteFold
              .rows({
                sensor: row.key,
                ticked: TickSelection.of(input.ticks).visibleSuites(
                  PluginName.of(row.key),
                  names,
                ),
                locked,
                behind: fold.behind,
              })
              .map((one) => ({ ...one, state: lookedState(one.state) })),
          },
        };
      }

      const current =
        row.state.kind === "current" && row.state.at !== null
          ? {
              icon: full.icon,
              text: new Age(row.state.at, input.now).text("short"),
            }
          : full;
      const isTicked = freshness.ticked(row.key);

      if (sensorSettingsError !== null && sensor !== undefined) {
        return {
          ...base,
          ticked: isTicked,
          tick: isTicked ? "on" : "off",
          tone: "bad",
          text: { icon: "circle-x", text: "settings error" },
          stateTitle: sensorSettingsError,
          reason: sensorSettingsError,
          fold: null,
        };
      }

      return {
        ...base,
        ticked: isTicked,
        tick: isTicked ? "on" : "off",
        tone: null,
        text:
          run?.partial?.sensor === row.key
            ? { icon: "circle-dashed", text: run.partial.text }
            : current,
        stateTitle: titled,
        ...(notMeasured === null ? {} : { reason: notMeasured }),
        fold: null,
      };
    });

  return {
    header: header(input, run),
    scope: scopeOf(input),
    freshness,
    summary: freshness.summary,
    run,
    rows,
    reports: reportRows(input.sensors, input.now),
    button: buttonOf(input, run, freshness.action.primary),
    mode: runningMode(input, freshness.action.mode),
    planned,
    pending: false,
    mark: panelMark(input),
    confirm:
      input.describeAsk == null
        ? null
        : describeAskText(input.describeAsk, answered?.describeRateMs ?? null),
    estimate:
      locked ||
      planned.idle ||
      freshness.action.primary.status === "waiting" ||
      freshness.action.primary.status === "checking"
        ? null
        : estimateLine(answered?.parts ?? [], input.estimateFailed ?? false),
    estimateRequest,
  };
}

function runningOf(
  progress: PluginProgress,
  suites: readonly string[],
): SuiteRunning {
  const counted = progress.progress;

  if (counted?.step !== undefined) {
    return { suite: counted.step, done: counted.done, total: counted.total };
  }

  if (counted !== undefined && suites.length === 1) {
    return {
      suite: suites[0] as string,
      done: counted.done,
      total: counted.total,
    };
  }

  const stage = progress.note;

  return {
    suite: "",
    done: counted?.done ?? null,
    total: counted?.total ?? null,
    ...(stage === undefined ? {} : { stage }),
  };
}

function buttonOf(
  input: PanelInput,
  run: RunModel | null,
  primary: { label: string; disabled: boolean },
): ScanPanelModel["button"] {
  if (run?.active === true) {
    return {
      scanning: true,
      label: run.button.label,
      disabled: false,
      stop: true,
    };
  }

  if (run?.refused === true) {
    return {
      scanning: false,
      label: run.button.label,
      disabled: false,
    };
  }

  return {
    scanning: input.scanning && input.external !== true,
    label: primary.label,
    disabled: primary.disabled,
  };
}

function scopeOf(input: PanelInput): ScanPanelModel["scope"] {
  if (!input.view) {
    return null;
  }

  return {
    caption: scopeCaption(input.view.name, input.view.modules.length),
    on: input.ticks.onlyView,
    disabled: input.scanning,
    canvasEmpty: input.view.modules.length === 0,
  };
}

function panelMark(input: PanelInput): boolean {
  return (
    input.sensors.some(({ status }) => status === "failed") ||
    Object.keys(input.run.failures).length > 0
  );
}

function runningMode(
  input: Pick<PanelInput, "scanning" | "runMode">,
  mode: FreshnessModel["action"]["mode"],
): FreshnessModel["action"]["mode"] {
  return input.scanning && input.runMode !== undefined
    ? { ...mode, value: input.runMode }
    : mode;
}

export function opensScanPanel(
  previous: string | null,
  current: string | null,
): boolean {
  return current === "scan" && previous !== "scan";
}
