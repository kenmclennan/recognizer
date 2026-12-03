import type { StoredAppSettings } from "../configuration/stored-app-settings.value-object.js";
import type { PluginProgress } from "../run/scan-event.event.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { Prices } from "./describe-prices.value-object.js";
import type { DescribeRequest } from "./describe-request.value-object.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { LocatedDescriber } from "./located-describer.value-object.js";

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
