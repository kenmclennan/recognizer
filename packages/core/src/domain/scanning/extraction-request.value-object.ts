import type { Repository } from "../repository.js";
import type { PhaseRecorder } from "../run/phase-recorder.port.js";
import type { ScanSink } from "../run/scan-sink.port.js";
import type { Gap } from "../sensing/gap.value-object.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface ExtractScansInput {
  readonly root: RepositoryRoot;
  readonly force: boolean;
  readonly commit: string | null;
  readonly modified: boolean | null;
  readonly detected: string[];
  readonly named: Record<string, string>;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
  readonly recorder: PhaseRecorder;
}

export type ExtractOutcome =
  | { readonly stopped: true }
  | { readonly stopped: false; readonly refused: readonly Gap[] }
  | {
      readonly stopped: false;
      readonly repository: Repository;
      readonly missing: string[];
    };
