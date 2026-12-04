import {
  type DocumentFreshness,
  type Finding,
  type HealthDisc,
  type ModuleStanding,
  type PolicyRule,
  type Principle,
  type PublishedFindingEntry,
  type PublishedLimits,
  type SelectionStandings,
  SelectionTally,
  type SensorFindingsHeader,
  type SensorProblem,
  type SensorRefusal,
  type SensorRowState,
  type SensorRunStatus,
  SensorStatusBoard,
  type SuiteStanding,
  TestsDigest,
} from "@recognizer/core";
import type { ConfigWire, Overlay } from "recognizer";
import type { PlannedWork } from "./estimate-text";
import type { Loaded } from "./scan-loading";
import { scansCommit } from "./scans-commit";

export type SensorStatus = SensorRunStatus;

export type Refusal = SensorRefusal;

export type FindingsFiles = {
  files: {
    name: string;
    document: SensorFindingsHeader;
    modifiedMs: number | null;
    shown: Finding[];
    hidden: Finding[];
    visible: Finding[];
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
  standing: Record<string, ModuleStanding>;
  folders: Record<string, HealthDisc>;
  selections: SelectionStandings;
  refusals: Record<string, Refusal>;
  freshness: Record<string, DocumentFreshness>;
  lastRun: string | null;
};

export type SensorInputs = {
  configText: string | null;
  configHash: string;
  config: ConfigWire | null;
  configProblem: string | null;
  configDisplayName: string;
  policyDisplayName: string;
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
  findings: PublishedFindingEntry[];
  settings: InstalledSetting[];
  principles?: Principle[];
};

export type InstalledMetric = {
  name: string;
  label: string;
  title: string;
  help: string;
  type: "ratio" | "count" | "number" | "boolean";
  granularity: "module" | "member" | "folder";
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
  | { status: "ok"; sensors: InstalledSensor[]; limits?: PublishedLimits }
  | { status: "unavailable"; reason: string };

export type WorkRequest = {
  sensor: string;
  modules: readonly string[] | null;
  suites: string[] | null;
};

export type SensorsPort = {
  readResults(tests?: TestsDigest): Promise<StoredResults>;
  readTestsHash(known: Record<string, string>): Promise<string | null>;
  clearResults(name: string): Promise<void>;
  inputs(): Promise<SensorInputs>;
  sensorList(): Promise<InstalledSensors>;
  rows(): Promise<Record<string, SensorRowState>>;
  held(): Promise<string[]>;
  unreadable(): Promise<Record<string, string>>;
  rereadSensors(): Promise<void>;
  describer(): Promise<DescriberInEffect>;
  plannedWork(request: WorkRequest): Promise<PlannedWork | null>;
};

export const NO_INPUTS: SensorInputs = {
  configText: null,
  configHash: "",
  config: null,
  configProblem: null,
  configDisplayName: "",
  policyDisplayName: "",
  registeredSensors: [],
  describerRegistered: false,
  policy: null,
  policyProblem: null,
  baseline: null,
  baselineProblem: null,
  refused: [],
};

export class InertSensors implements SensorsPort {
  async readResults(): Promise<StoredResults> {
    return {
      findings: { files: [], refused: [] },
      overlays: { files: [], refused: [] },
      documentOrder: [],
      standing: {},
      folders: {},
      selections: new SelectionTally().standings(),
      refusals: {},
      freshness: {},
      lastRun: null,
    };
  }

  async readTestsHash(): Promise<string | null> {
    return null;
  }

  async clearResults(): Promise<void> {}

  async inputs(): Promise<SensorInputs> {
    return NO_INPUTS;
  }

  async sensorList(): Promise<InstalledSensors> {
    return {
      status: "unavailable",
      reason: "the installed sensors are not available",
    };
  }

  async rows(): Promise<Record<string, SensorRowState>> {
    return {};
  }

  async held(): Promise<string[]> {
    return [];
  }

  async unreadable(): Promise<Record<string, string>> {
    return {};
  }

  async rereadSensors(): Promise<void> {}

  async describer(): Promise<DescriberInEffect> {
    return {
      status: "unavailable",
      reason: "the describer is not available",
    };
  }

  async plannedWork(): Promise<PlannedWork | null> {
    return null;
  }
}

export { scansCommit };

export class SensorLoading {
  constructor(private readonly port: SensorsPort) {}

  async load(loaded: Loaded): Promise<Loaded> {
    const inputs = await this.port.inputs();
    const tests = await this.testsDigest();
    const stored = await this.port.readResults(tests);
    const board = new SensorStatusBoard({
      problems: this.problems(inputs),
      rows: await this.port.rows().catch(() => ({})),
      held: await this.port.held().catch(() => []),
      files: stored.findings.files.map((file) => ({
        name: file.name,
        document: file.document,
        modifiedMs: file.modifiedMs ?? null,
        findings: file.shown.length + file.hidden.length,
        suites: file.suites ?? null,
      })),
      refused: stored.findings.refused,
      unreadable: await this.port.unreadable().catch(() => ({})),
      registered: inputs.registeredSensors,
      refusals: stored.refusals,
    });

    return {
      ...loaded,
      policy: inputs.policy,
      baselineProblem: inputs.baselineProblem,
      standing: stored.standing,
      folders: stored.folders,
      selections: stored.selections,
      findings: this.findings(stored),
      sensors: board.statuses(),
      overlays: stored.overlays.files,
      overlaysUnreadable: stored.overlays.refused,
      tests,
      freshness: stored.freshness,
      split: this.split(stored.findings.files),
      measured: this.measured(stored.findings.files),
      lastRun: stored.lastRun,
    };
  }

  private async testsDigest(): Promise<TestsDigest> {
    try {
      const value = await this.port.readTestsHash({});

      return value === null ? TestsDigest.NONE : TestsDigest.of(value);
    } catch (error) {
      return TestsDigest.unreadable(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private problems(inputs: SensorInputs): SensorProblem[] {
    return [
      { name: inputs.configDisplayName, reason: inputs.configProblem },
      { name: inputs.policyDisplayName, reason: inputs.policyProblem },
    ].flatMap(({ name, reason }) =>
      reason === null ? [] : [{ name, reason }],
    );
  }

  private split(files: FindingsFiles["files"]): Loaded["split"] {
    const split: Loaded["split"] = {};

    for (const { name, shown, hidden, visible } of files) {
      split[name] = { shown, hidden, visible };
    }

    return split;
  }

  private measured(files: FindingsFiles["files"]): Loaded["measured"] {
    const measured: Loaded["measured"] = {};

    for (const { name, measured: ids } of files) {
      measured[name] = ids;
    }

    return measured;
  }

  private findings(stored: StoredResults): SensorFindingsHeader[] {
    return stored.documentOrder.flatMap((name) => {
      const file = stored.findings.files.find((one) => one.name === name);

      return file === undefined ? [] : [file.document];
    });
  }
}
