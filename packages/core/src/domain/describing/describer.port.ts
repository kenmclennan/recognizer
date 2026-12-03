import type { StoredAppSettings } from "../configuration/stored-app-settings.value-object.js";
import type { Repository } from "../repository.js";
import type {
  DescribeProjection,
  PluginProgress,
} from "../run/scan-event.event.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { HeldLock } from "../shared/scan-lock.port.js";
import type { Prices } from "./describe-prices.value-object.js";
import type { DescribeRequest } from "./describe-request.value-object.js";
import type { DescribeSelection } from "./describe-selection.value-object.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { LocatedDescriber } from "./located-describer.value-object.js";
import type { SpendLimit } from "./spend-limit.value-object.js";

export interface CallResult {
  readonly started: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface RunningCall {
  readonly result: Promise<CallResult>;
  kill(): void;
}

export interface SourceText {
  readonly text: string;
  readonly hash: string;
}

export interface DescribeSession {
  readSource(module: string): SourceText | null;
  writeRequest(index: number, document: unknown): string;
  start(
    command: readonly string[],
    onEvent: (name: string, event: PluginProgress) => void,
  ): RunningCall;
  close(): void;
}

export interface DescribingSource {
  readonly config: StoredAppSettings;
  readonly published: readonly unknown[];
  readonly prices: Prices | undefined;
}

export interface ProbeResult {
  readonly started: boolean;
  readonly status: number | null;
}

export interface Describer {
  locate(root: RepositoryRoot): LocatedDescriber;
  probe(program: string, args: string[], cwd: RepositoryRoot): ProbeResult;
  describingSource(
    describer: DescriberRef,
    root: RepositoryRoot,
  ): DescribingSource;
  readSource(root: RepositoryRoot, module: string): SourceText | null;
  requestDocument(request: DescribeRequest): unknown;
  open(root: RepositoryRoot, say: Say): DescribeSession;
}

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
  readonly invocation: readonly string[];
}

export interface DescribeFilesInput {
  readonly root: RepositoryRoot;
  readonly repository: Repository;
  readonly describer: DescriberRef;
  readonly selection: DescribeSelection;
  readonly values: Readonly<Record<string, string | number | boolean>>;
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
  readonly install: Readonly<Record<string, string>>;
}
