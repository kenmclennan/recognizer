import type { PluginEvent } from "../plugins/plugin-event.event.js";
import type { Gap } from "../sensing/gap.value-object.js";
import type {
  EventEntry,
  PhaseName,
  SkippedPhase,
} from "../shared/run-entry.value-object.js";

export interface DescribeProjection {
  readonly modules: number;
  readonly model: string;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cost_usd: number | null;
}

export interface DescribeStop {
  readonly cause: "limit" | "failures";
  readonly module: string;
  readonly reason: string;
  readonly described: number;
  readonly not_described: readonly string[];
  readonly threshold: number;
}

export interface DescribeResult {
  readonly described: readonly string[];
  readonly failed: readonly { module: string; reason: string }[];
  readonly current: number;
  readonly pruned: readonly string[];
  readonly stopped: DescribeStop | null;
}

export type PluginProgress = PluginEvent;

export type PhaseDetail =
  | {
      readonly state: "run";
      readonly commit: string | null;
      readonly reason: string;
      readonly languages?: readonly string[];
    }
  | { readonly state: "current"; readonly commit: string }
  | { readonly total: number };

export interface SummaryPhase {
  readonly phase: PhaseName;
  readonly entries: readonly EventEntry[];
}

export type ScanEvent =
  | { type: "preflight"; state: "run" }
  | { type: "preflight"; state: "ok" }
  | { type: "preflight"; state: "gaps"; gaps: Gap[] }
  | { type: "phase-started"; phase: PhaseName }
  | { type: "phase"; phase: PhaseName; detail: PhaseDetail }
  | { type: "start"; phase: PhaseName; name: string }
  | { type: "plugin"; phase: PhaseName; name: string; data: PluginProgress }
  | { type: "entry"; phase: PhaseName; entry: EventEntry; file?: string }
  | { type: "analysis"; state: "run" | "done" | "failed"; files?: number }
  | { type: "projection"; projection: DescribeProjection }
  | { type: "confirmation-asked"; projection: DescribeProjection }
  | { type: "confirmation-answered"; describe: boolean }
  | { type: "describing-stopped"; stop: DescribeStop }
  | { type: "describing-finished"; result: DescribeResult }
  | {
      type: "notice";
      stream: "stdout" | "stderr";
      text: string;
      humanOnly: boolean;
    }
  | {
      type: "summary";
      repository: string;
      commit: string | null;
      modified: boolean | null;
      exit: 0 | 1 | 4;
      phases: SummaryPhase[];
      removed: string[];
      skipped: SkippedPhase[];
      log: string | null;
    };
