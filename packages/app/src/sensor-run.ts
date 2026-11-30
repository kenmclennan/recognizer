import {
  type AnalysisDescriptor,
  type AnalysisLimits,
  analysisDescriptorOf,
  DEFAULT_STRUCTURE_SETTINGS,
  type Diagnosis,
  type DocumentFreshness,
  type Finding,
  type PolicyRule,
  type Principle,
  type SensorExclusion,
  type SensorFindingsHeader,
  type SensorRowState,
  type SuiteStanding,
  type UnknownFiles,
} from "@recognizer/core";
import type { Config, FindingEntry, Overlay } from "recognizer";
import type { PlannedWork } from "./estimate-text";
import type { Loaded, LoadedScan } from "./scan-loading";
import { scansCommit } from "./scans-commit";

export type SensorStatus = {
  name: string;
  status: "ran" | "failed" | "off" | "stale" | "not run";
  reason?: string;
  findings?: number;
  modifiedMs?: number | null;
  reported?: { at: string; commit: string };
  notMeasured?: string[];
  commit?: string;
  modified?: boolean;
  stopped?: { measured: number; total: number };
  partial?: { measured: number; total: number };
  excluded?: SensorExclusion;
  unowned?: SensorExclusion;
  unknownFiles?: UnknownFiles;
  diagnosis?: Diagnosis;
  refusal?: Refusal;
  measured?: { inputs?: Record<string, string>; tests?: string };
  suites?: readonly SuiteStanding[];
};

export type Refusal = { reason: string; diagnosis?: Diagnosis; at: number };

export type FindingsFiles = {
  files: {
    name: string;
    document: SensorFindingsHeader;
    modifiedMs: number | null;
    shown: Finding[];
    hidden: Finding[];
    sentences?: Record<string, string> | null;
    measured: string[];
    suites?: SuiteStanding[] | null;
  }[];
  refused: { name: string; reason: string }[];
};

export type OverlayFiles = {
  files: { name: string; overlay: Overlay; modifiedMs: number | null }[];
  refused: { name: string; reason: string }[];
};

export type StoredResults = {
  findings: FindingsFiles;
  overlays: OverlayFiles;
  documentOrder: string[];
  refusals: Record<string, Refusal>;
  freshness: Record<string, DocumentFreshness>;
  lastRun: string | null;
};

export type SensorInputs = {
  configText: string | null;
  config: Config | null;
  configProblem: string | null;
  registeredSensors: string[];
  describerRegistered: boolean;
  policy: PolicyRule[] | null;
  policyProblem: string | null;
  baseline: string[] | null;
  baselineProblem: string | null;
  refused: string[];
};

export type InstalledSensor = {
  name: string;
  display: string;
  description: string;
  expansion?: string;
  settings_title?: string;
  runsTests: boolean;
  scoped: boolean;
  plannedWork?: { verb: string };
  logPath?: string;
  listed: boolean;
  metrics: InstalledMetric[];
  findings: FindingEntry[];
  settings: InstalledSetting[];
  principles?: Principle[];
};

export type InstalledMetric = {
  name: string;
  label: string;
  title: string;
  help: string;
  type: "ratio" | "count" | "number" | "boolean";
  granularity: "module" | "member";
  bad: "high" | "low";
  cell?: number;
  unlisted?: boolean;
  published?: { value: number; source: string };
};

export type InstalledSetting = {
  key: string;
  type: string;
  values?: string[];
  default?: string | number | boolean;
  defaults?: Record<string, string | number | boolean>;
  label?: string;
  labels?: Record<string, string>;
  unit?: string;
  units?: Record<string, string>;
  order?: number;
  limit?: {
    metric: string;
    direction: "above" | "below";
    severity?: string;
  };
};

export type DescriberInEffect =
  | {
      status: "ok";
      command: string[];
      version: string;
    }
  | { status: "unavailable"; reason: string };

export type InstalledSensors =
  | { status: "ok"; sensors: InstalledSensor[]; limits?: AnalysisLimits }
  | { status: "unavailable"; reason: string };

export type WorkRequest = {
  sensor: string;
  modules: string[] | null;
  suites: string[] | null;
};

export type SensorsPort = {
  readResults(tests?: string | null): Promise<StoredResults>;
  readTestsHash(known: Record<string, string>): Promise<string | null>;
  clearResults(name: string): Promise<void>;
  inputs(): Promise<SensorInputs>;
  sensorList(): Promise<InstalledSensors>;
  analysis(): Promise<AnalysisDescriptor>;
  rows(): Promise<Record<string, SensorRowState>>;
  rereadSensors(): Promise<void>;
  describer(): Promise<DescriberInEffect>;
  plannedWork(request: WorkRequest): Promise<PlannedWork | null>;
};

export const NO_INPUTS: SensorInputs = {
  configText: null,
  config: null,
  configProblem: null,
  registeredSensors: [],
  describerRegistered: false,
  policy: null,
  policyProblem: null,
  baseline: null,
  baselineProblem: null,
  refused: [],
};

export const inertSensors: SensorsPort = {
  readResults: async () => ({
    findings: { files: [], refused: [] },
    overlays: { files: [], refused: [] },
    documentOrder: [],
    refusals: {},
    freshness: {},
    lastRun: null,
  }),
  readTestsHash: async () => null,
  clearResults: async () => {},
  inputs: async () => NO_INPUTS,
  sensorList: async () => ({
    status: "unavailable",
    reason: "the installed sensors are not available",
  }),
  analysis: async () => analysisDescriptorOf("off"),
  rows: async () => ({}),
  rereadSensors: async () => {},
  describer: async () => ({
    status: "unavailable",
    reason: "the describer is not available",
  }),
  plannedWork: async () => null,
};

export type SensorRun = {
  statuses: SensorStatus[];
};

export { scansCommit };

export async function senseRepository(
  _scans: LoadedScan[],
  inputs: Pick<
    SensorInputs,
    "config" | "configProblem" | "policyProblem" | "registeredSensors"
  >,
  port: Pick<SensorsPort, "readResults">,
  analysis: Pick<AnalysisDescriptor, "status" | "unmeasured">,
  rows: Record<string, SensorRowState>,
): Promise<SensorRun> {
  const statuses: SensorStatus[] = [];

  if (inputs.configProblem !== null) {
    statuses.push({
      name: "config.yaml",
      status: "failed",
      reason: inputs.configProblem,
    });
  }

  if (inputs.policyProblem !== null) {
    statuses.push({
      name: "policy.yaml",
      status: "failed",
      reason: inputs.policyProblem,
    });
  }

  const read = (await port.readResults()).findings;
  const structureFile = read.files.find(({ name }) => name === "structure");
  const { status } = analysis;

  const structureRefusal = read.refused.find(
    ({ name }) => name === "structure",
  );
  const structureUnreadable = structureRefusal !== undefined;

  if (!structureUnreadable && status.status === "ran") {
    statuses.push({
      name: "structure",
      status: "ran",
      commit: status.commit,
      modified: status.modified,
      modifiedMs: structureFile?.modifiedMs ?? null,
      ...(analysis.unmeasured.length > 0
        ? { notMeasured: [...analysis.unmeasured] }
        : {}),
      ...(status.unknownFiles === undefined
        ? {}
        : { unknownFiles: status.unknownFiles }),
    });
  } else if (!structureUnreadable) {
    statuses.push({ name: "structure", status: status.status });
  }

  const registered = inputs.registeredSensors;

  const failed = Object.entries(rows)
    .filter(
      ([name, state]) =>
        state === "failed" && !read.files.some((file) => file.name === name),
    )
    .map(([name]) => name);

  for (const name of failed) {
    statuses.push({
      name,
      status: "failed",
      reason:
        read.refused.find((one) => one.name === name)?.reason ??
        "could not be read",
    });
  }

  if (structureRefusal !== undefined) {
    statuses.push({
      name: "structure",
      status: "failed",
      reason: structureRefusal.reason,
    });
  }

  for (const file of read.files) {
    if (file.name === "structure") {
      continue;
    }

    try {
      const document = file.document;

      statuses.push({
        name: file.name,
        status: rows[file.name] === "stale" ? "stale" : "ran",
        measured: {
          ...(document.inputs !== undefined ? { inputs: document.inputs } : {}),
          ...(document.tests !== undefined ? { tests: document.tests } : {}),
        },
        findings: file.shown.length + file.hidden.length,
        modifiedMs: file.modifiedMs ?? null,
        commit: document.commit,
        ...(document.stopped !== undefined
          ? { stopped: document.stopped }
          : {}),
        ...(document.partial !== undefined
          ? { partial: document.partial }
          : {}),
        ...(document.excluded !== undefined
          ? { excluded: document.excluded }
          : {}),
        ...(document.unowned !== undefined
          ? { unowned: document.unowned }
          : {}),
        ...(document.diagnosis !== undefined
          ? { diagnosis: document.diagnosis }
          : {}),
        ...(file.suites != null ? { suites: file.suites } : {}),
        ...(document.reportedAt !== undefined && !registered.includes(file.name)
          ? { reported: { at: document.reportedAt, commit: document.commit } }
          : {}),
      });
    } catch (error) {
      statuses.push({
        name: file.name,
        status: "failed",
        reason: (error as Error).message,
      });
    }
  }

  for (const [name, state] of Object.entries(rows)) {
    if (state === "not run" && !statuses.some((one) => one.name === name)) {
      statuses.push({ name, status: "not run" });
    }
  }

  for (const [name, state] of Object.entries(rows)) {
    if (state === "off" && !statuses.some((one) => one.name === name)) {
      statuses.push({ name, status: "off" });
    }
  }

  for (const name of registered) {
    if (!statuses.some((status) => status.name === name)) {
      statuses.push({ name, status: "not run" });
    }
  }

  return { statuses };
}

function splitOf(files: FindingsFiles["files"]): Loaded["split"] {
  const split: Loaded["split"] = {};

  for (const { name, shown, hidden, sentences } of files) {
    split[name] = { shown, hidden, sentences: sentences ?? {} };
  }

  return split;
}

function measuredOf(files: FindingsFiles["files"]): Loaded["measured"] {
  const measured: Loaded["measured"] = {};

  for (const { name, measured: ids } of files) {
    measured[name] = ids;
  }

  return measured;
}

function findingsOf(stored: StoredResults): SensorFindingsHeader[] {
  return stored.documentOrder.flatMap((name) => {
    const file = stored.findings.files.find((one) => one.name === name);

    return file === undefined ? [] : [file.document];
  });
}

export async function withSensors(
  loaded: Loaded,
  port: SensorsPort,
): Promise<Loaded> {
  const inputs = await port.inputs();
  const tests = await port.readTestsHash({}).catch(() => null);
  const stored = await port.readResults(tests);
  const descriptor = await port.analysis().catch(() => null);
  const rows = await port.rows().catch(() => ({}));
  const run = await senseRepository(
    loaded.scans,
    inputs,
    { readResults: async () => stored },
    descriptor ??
      analysisDescriptorOf(
        DEFAULT_STRUCTURE_SETTINGS,
        stored.findings.files.find(({ name }) => name === "structure")
          ?.document ?? null,
      ),
    rows,
  );
  const overlays = stored.overlays;
  const refusals = stored.refusals;

  return {
    ...loaded,
    policy: inputs.policy,
    baseline: inputs.baseline,
    baselineProblem: inputs.baselineProblem,
    findings: findingsOf(stored),
    sensors: run.statuses.map((status) =>
      status.status !== "failed" && refusals[status.name] !== undefined
        ? { ...status, refusal: refusals[status.name] }
        : status,
    ),
    overlays: overlays.files,
    overlaysUnreadable: overlays.refused,
    tests,
    freshness: stored.freshness,
    split: splitOf(stored.findings.files),
    measured: measuredOf(stored.findings.files),
    lastRun: stored.lastRun,
  };
}
