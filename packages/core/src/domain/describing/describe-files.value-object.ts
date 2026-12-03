import type { Repository } from "../repository.js";
import type {
  DescribeProjection,
  PluginProgress,
} from "../run/scan-event.event.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { HeldLock } from "../shared/scan-lock.port.js";
import type { Prices } from "./describe-prices.value-object.js";
import type { DescribeSelection } from "./describe-selection.value-object.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { LocatedDescriber } from "./located-describer.value-object.js";
import type { SpendLimit } from "./spend-limit.value-object.js";

export interface DescribeWatcher {
  projected(projection: DescribeProjection): void;
  asking(projection: DescribeProjection): Promise<void>;
  answered(describe: boolean): void;
  started(total: number): void;
  entry(entry: RunEntry): void;
  event(name: string, event: PluginProgress): void;
  say(stream: "stdout" | "stderr", text: string): void;
}

export interface DescribeRecord {
  readonly by: string | undefined;
  readonly invocation: string[];
}

export interface DescribeFilesInput {
  readonly root: RepositoryRoot;
  readonly repository: Repository;
  readonly describer: DescriberRef;
  readonly selection: DescribeSelection;
  readonly values: Record<string, string | number | boolean>;
  readonly concurrentRuns: number;
  readonly prices: Prices | undefined;
  readonly spendLimit: SpendLimit;
  readonly lock: HeldLock | null;
  readonly record: DescribeRecord | null;
  readonly watcher: DescribeWatcher;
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
