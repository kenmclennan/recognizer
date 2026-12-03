import type { Repository } from "../repository.js";
import type { PhaseRecorder } from "../run/phase-recorder.port.js";
import type {
  DescribeProjection,
  PluginProgress,
} from "../run/scan-event.event.js";
import type { ScanSink } from "../run/scan-sink.port.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { HeldLock } from "../shared/scan-lock.port.js";
import type { Prices } from "./describe-prices.value-object.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { DescribingSettings } from "./describing-settings.value-object.js";
import type { LocatedDescriber } from "./located-describer.value-object.js";

export interface DescribeFilesInput {
  readonly root: RepositoryRoot;
  readonly repository: Repository;
  readonly missing: string[];
  readonly located: LocatedDescriber;
  readonly settings: DescribingSettings;
  readonly selection: "all" | "stale";
  readonly within: readonly string[] | undefined;
  readonly confirmAbove: number | undefined;
  readonly lock: HeldLock | null;
  readonly sink: ScanSink;
  readonly recorder: PhaseRecorder;
}

export type DescribeOutcome =
  | { readonly halted: true }
  | {
      readonly halted: false;
      readonly failed: boolean;
      readonly limited: boolean;
    };

export interface FindDescriberGapsInput {
  readonly root: RepositoryRoot;
  readonly describe: boolean;
  readonly located: LocatedDescriber;
  readonly install: Record<string, string>;
}

export type DescribeSelection =
  | { readonly kind: "stale"; readonly within?: readonly string[] }
  | { readonly kind: "all"; readonly within?: readonly string[] }
  | { readonly kind: "names"; readonly names: string[] };

export interface DescribeModulesRequest {
  readonly root: RepositoryRoot;
  readonly repository: Repository;
  readonly describer: DescriberRef;
  readonly selection: DescribeSelection;
  readonly values: Record<string, string | number | boolean>;
  readonly concurrentRuns: number;
  readonly prices?: Prices;
  readonly confirm?: (projection: DescribeProjection) => Promise<boolean>;
  readonly onProjection?: (projection: DescribeProjection) => void;
  readonly onStart?: (total: number) => void;
  readonly onEntry?: (entry: RunEntry) => void;
  readonly onEvent?: (name: string, event: PluginProgress) => void;
  readonly say: Say;
}

export type DescribeRecordedRequest = DescribeModulesRequest & {
  readonly by: string | undefined;
  readonly invocation: string[];
};
