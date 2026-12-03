import {
  type ScanTicks,
  type TickChange,
  TickSelection,
} from "@recognizer/core";
import type { PlanRequest, ScanPlanView, ScanRunRecord } from "recognizer";
import type { EstimateAnswer, EstimateRequest } from "./estimate-text";
import type { ScanPlan } from "./scan-panel-model";
import type { ScanReport } from "./scan-report";

export type ScanRunResult =
  | { status: "finished"; exitCode: 0 | 1 }
  | { status: "stopped" }
  | { status: "command-missing"; hint: string }
  | { status: "failed"; exitCode: number; stderr: string }
  | { status: "refused"; reason: string }
  | { status: "attached" }
  | { status: "gaps"; gaps: ScanRunRecord["gaps"] };

export type StoredTicks = {
  describe: boolean;
  sensors: boolean;
  ticked: string[] | null;
  onlyView?: boolean;
  remembered: boolean;
  suites?: ScanTicks["suites"];
  folds?: string[];
};

export type WrittenTicks = Omit<ScanTicks, "ticked" | "armed"> & {
  ticked: string[];
};

export type DescribingSettings = {
  batchSize: number;
  confirmAboveUsd: number;
};

export type RunEvent = { kind: "run"; run: ScanRunRecord | null };

export type ScanRunPlan = ScanPlan & {
  plannedMs?: Readonly<Record<string, number>>;
};

export type ScanPort = {
  run(plan: ScanRunPlan): Promise<ScanRunResult>;
  stop(): Promise<void>;
  answerDescribe(describe: boolean): Promise<void>;
  readCache(): Promise<ScanReport>;
  readTicks(): Promise<StoredTicks>;
  writeTicks(ticks: WrittenTicks): Promise<void>;
  readDescribing(): Promise<DescribingSettings>;
  watchExternal(): Promise<void>;
  plan(request: PlanRequest): Promise<ScanPlanView>;
  estimate(request: EstimateRequest): Promise<EstimateAnswer>;
  changeTicks(ticks: ScanTicks, changes: TickChange[]): Promise<ScanTicks>;
  onRun(handler: (event: RunEvent) => void): () => void;
};

export class InertScan implements ScanPort {
  async run(): Promise<ScanRunResult> {
    return { status: "finished", exitCode: 0 };
  }

  async stop(): Promise<void> {}

  async answerDescribe(): Promise<void> {}

  async readCache(): Promise<ScanReport> {
    return { scans: [], notices: [] };
  }

  async readTicks(): Promise<StoredTicks> {
    return {
      describe: false,
      sensors: false,
      ticked: null,
      remembered: false,
      suites: {},
      folds: [],
    };
  }

  async writeTicks(): Promise<void> {}

  async readDescribing(): Promise<DescribingSettings> {
    return { batchSize: 1, confirmAboveUsd: 0 };
  }

  async watchExternal(): Promise<void> {}

  async plan(): Promise<ScanPlanView> {
    return {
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
  }

  async estimate(): Promise<EstimateAnswer> {
    return { lastRun: null, describeRateMs: null, parts: [] };
  }

  async changeTicks(
    ticks: ScanTicks,
    changes: TickChange[],
  ): Promise<ScanTicks> {
    return TickSelection.of(ticks).afterChanges(changes).ticks;
  }

  onRun(): () => void {
    return () => {};
  }
}
