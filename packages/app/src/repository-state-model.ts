import type {
  FreshnessView,
  PluginRunView,
  RepositoryState,
  RunView,
} from "@recognizer/core";
import { ANALYSIS_KEY } from "@recognizer/core";
import type { ResultDocuments } from "./repository-state-port";
import type {
  FindingsFiles,
  InstalledMetric,
  InstalledSensor,
  InstalledSensors,
  InstalledSetting,
  OverlayFiles,
  StoredResults,
} from "./sensor-run";

export type HeldRevision = {
  stream: string;
  state: RepositoryState;
};

export type SensorRow = {
  name: string;
  display: string;
  registered: boolean;
  reason: string | null;
  run: PluginRunView | null;
  freshness: FreshnessView | null;
  unreadable: boolean;
};

export type CatalogView =
  | { state: "read" }
  | { state: "unavailable"; reason: string };

export type RunActivity = {
  busy: boolean;
  external: boolean;
};

export function acceptRevision(
  held: HeldRevision | null,
  stream: string,
  state: RepositoryState,
): HeldRevision {
  if (
    held !== null &&
    held.stream === stream &&
    held.state.repository === state.repository &&
    state.revision <= held.state.revision
  ) {
    return held;
  }

  return { stream, state };
}

function isActive(run: RunView | null): run is RunView {
  return run !== null && (run.state === "checking" || run.state === "running");
}

export function activityOf(run: RunView | null, ownRun: boolean): RunActivity {
  const active = isActive(run);

  return {
    busy: active,
    external: active && !ownRun,
  };
}

export function runActivity(
  state: RepositoryState,
  ownRun: boolean,
): RunActivity {
  return activityOf(state.run, ownRun);
}

export function sensorRows(state: RepositoryState): SensorRow[] {
  const plugins = state.run?.plugins ?? [];

  return state.registry.entries.map((entry) => {
    const run = plugins.find((plugin) => plugin.name === entry.name) ?? null;
    const unreadable = (state.results[entry.name]?.results ?? []).some(
      (result) => result.findingsUnreadable,
    );

    return {
      name: entry.name,
      display: entry.manifest?.display ?? entry.name,
      registered: entry.registered,
      reason: entry.reason,
      run,
      freshness: state.freshness[entry.name] ?? null,
      unreadable,
    };
  });
}

export function unreadableReasonsOf(
  state: RepositoryState,
): Record<string, string> {
  return state.unreadable;
}

export function registeredRows(state: RepositoryState): SensorRow[] {
  return sensorRows(state).filter((row) => row.registered);
}

export function catalogView(state: RepositoryState): CatalogView {
  const { catalog } = state.registry;

  return catalog.state === "unreadable"
    ? { state: "unavailable", reason: catalog.reason }
    : { state: "read" };
}

export function resultsChanged(
  before: RepositoryState | null,
  after: RepositoryState,
  name: string,
): boolean {
  const key = (state: RepositoryState | null): string =>
    JSON.stringify(
      (state?.results[name]?.results ?? []).map((entry) => [
        entry.commit,
        entry.modified,
        entry.findings,
        entry.overlay,
        entry.inputsDigest,
        entry.testsDigest,
        entry.findingsUnreadable,
        entry.overlayUnreadable,
      ]),
    );

  return key(before) !== key(after);
}

export function lastFinishedAt(state: RepositoryState | null): number | null {
  const run = state?.run ?? null;

  if (run === null || run.state !== "finished" || run.endedAt === null) {
    return null;
  }

  const at = Date.parse(run.endedAt);

  return Number.isNaN(at) ? null : at;
}

export function ranAtOf(
  scannedAt: number,
  state: RepositoryState | null,
): number {
  return Math.max(scannedAt, lastFinishedAt(state) ?? 0);
}

export function panelChanged(
  before: RepositoryState,
  after: RepositoryState,
): boolean {
  const key = (state: RepositoryState): string =>
    JSON.stringify([
      state.registry,
      state.results,
      state.freshness,
      state.unreadableReports,
      state.inputsDigest,
      state.planInputsDigest,
      state.analysis,
      state.rows,
      lastFinishedAt(state),
    ]);

  return key(before) !== key(after);
}

export function structureRowChanged(
  before: RepositoryState,
  after: RepositoryState,
): boolean {
  return JSON.stringify(before.structure) !== JSON.stringify(after.structure);
}

export function descriptionsChanged(
  before: RepositoryState,
  after: RepositoryState,
): boolean {
  return (
    JSON.stringify(before.descriptions) !== JSON.stringify(after.descriptions)
  );
}

export function installedSensorsOf(state: RepositoryState): InstalledSensors {
  const { catalog, entries } = state.registry;

  if (catalog.state === "unreadable") {
    return { status: "unavailable", reason: catalog.reason };
  }

  const sensors: InstalledSensor[] = [];
  const named = [
    { name: ANALYSIS_KEY, facts: state.analysis.manifest },
    ...entries
      .filter(({ name }) => name !== ANALYSIS_KEY)
      .map(({ name, manifest }) => ({ name, facts: manifest })),
  ];

  for (const { name, facts } of named) {
    if (facts === null) {
      continue;
    }

    sensors.push({
      name,
      display: facts.display,
      description: facts.description ?? "",
      ...(facts.expansion === undefined ? {} : { expansion: facts.expansion }),
      ...(facts.settingsTitle === undefined
        ? {}
        : { settings_title: facts.settingsTitle }),
      runsTests: facts.runsTests,
      scoped: facts.scoped,
      ...(facts.plannedWork === undefined
        ? {}
        : { plannedWork: facts.plannedWork }),
      ...(facts.logPath === undefined ? {} : { logPath: facts.logPath }),
      listed: facts.listed,
      metrics: [...(facts.metrics ?? [])] as InstalledMetric[],
      findings: [...(facts.findings ?? [])] as InstalledSensor["findings"],
      settings: [...(facts.settings ?? [])] as InstalledSetting[],
      ...(facts.principles === undefined
        ? {}
        : { principles: [...facts.principles] }),
    });
  }

  return { status: "ok", sensors, limits: state.analysis.limits };
}

export function storedResultsOf(documents: ResultDocuments): StoredResults {
  const findings: FindingsFiles = { files: [], refused: [] };
  const overlays: OverlayFiles = { files: [], refused: [] };
  const freshness: StoredResults["freshness"] = {};

  for (const [name, one] of Object.entries(documents.plugins)) {
    const modifiedMs = one.modifiedMs ?? null;

    if (one.findingsProblem !== null) {
      findings.refused.push({ name, reason: one.findingsProblem });
    } else if (
      one.findings !== null &&
      one.shown !== null &&
      one.hidden !== null &&
      one.visible !== null &&
      one.measured !== null
    ) {
      findings.files.push({
        name,
        document: one.findings,
        modifiedMs,
        shown: one.shown,
        hidden: one.hidden,
        visible: one.visible,
        sentences: one.sentences,
        measured: one.measured,
        suites: one.suites,
      });

      if (one.freshness !== null) {
        freshness[name] = one.freshness;
      }
    }

    if (one.overlayProblem !== null) {
      overlays.refused.push({ name, reason: one.overlayProblem });
    } else if (one.overlay !== null) {
      overlays.files.push({ name, overlay: one.overlay, modifiedMs });
    }
  }

  return {
    findings,
    overlays,
    documentOrder: documents.documentOrder,
    standing: documents.modules,
    folders: documents.folders,
    selections: documents.selections,
    refusals: documents.refusals,
    freshness,
    lastRun: documents.lastRun,
  };
}
