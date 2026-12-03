import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface HistoricalScanRequest {
  readonly repository: RepositoryRoot;
  readonly mode: "incremental";
  readonly sensors: null;
  readonly describe: false;
  readonly ignoreRetiredConfig: true;
  readonly invocation: string[];
}

export interface HistoricalScanEvent {
  readonly type: string;
  readonly stream?: string;
  readonly text?: string;
}

export type HistoricalScanOutcome =
  | { readonly status: "finished" | "stopped" }
  | { readonly status: "failed"; readonly reason: "phases" }
  | {
      readonly status: "failed";
      readonly reason: "invalid-request";
      readonly messages: string[];
    }
  | {
      readonly status: "failed";
      readonly reason: "crashed";
      readonly error: unknown;
    }
  | { readonly status: "refused"; readonly reason: "lock" }
  | {
      readonly status: "refused";
      readonly reason: "preflight";
      readonly gaps: { readonly line: string }[];
    };

export interface HistoricalScan {
  start(request: HistoricalScanRequest): {
    readonly events: AsyncIterable<HistoricalScanEvent>;
    readonly outcome: Promise<HistoricalScanOutcome>;
  };
}
