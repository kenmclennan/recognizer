import type { Prices } from "../../../domain/describing/describe-projection.js";
import type { DescribeRequest } from "../../../domain/describing/describe-request.js";
import type { EntryTiming } from "../../../domain/run-log-record.js";
import type { RunEntry } from "../../../domain/run-record.js";
import type { PluginProgress } from "../../../domain/scan-event.js";
import type { Say } from "../../shared/ports/process.js";
import type { DescriberRef } from "./describer-ref.js";

export interface LocatedDescriber {
  describer: DescriberRef | null;
  unreadable?: string;
  install?: string;
}

export interface CallResult {
  started: boolean;
  status: number | null;
  stdout: string;
  stderr: string;
}

export interface RunningCall {
  result: Promise<CallResult>;
  kill(): void;
}

export interface DescribeSession {
  readSource(path: string): { text: string; hash: string } | null;
  writeRequest(index: number, document: unknown): string;
  start(
    command: readonly string[],
    onEvent: (name: string, event: PluginProgress) => void,
  ): RunningCall;
  entry(name: string, timing: EntryTiming): RunEntry;
  close(): void;
}

export interface Describer {
  locate(root: string): LocatedDescriber;
  probe(
    program: string,
    args: string[],
    cwd: string,
  ): { started: boolean; status: number | null };
  settings(
    describer: DescriberRef,
    root: string,
  ): {
    model: string;
    batchSize: number;
    prices: Prices | undefined;
  };
  readSource(root: string, path: string): { text: string; hash: string } | null;
  requestDocument(request: DescribeRequest): unknown;
  open(root: string, say: Say): DescribeSession;
}
