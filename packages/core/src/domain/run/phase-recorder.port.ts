import type {
  EventEntry,
  PhaseName,
  RunEntry,
  RunPhase,
} from "../shared/run-entry.value-object.js";

export type RecordedPhase = RunPhase & { readonly phase: PhaseName };

export interface PhaseRecorder {
  start(phase: PhaseName): RecordedPhase;
  entry(
    phase: RecordedPhase,
    entry: RunEntry,
    extra?: Partial<EventEntry>,
    file?: string,
  ): void;
  timed(phase: RecordedPhase, durationMs: number): void;
  skip(phase: string, reason: string): void;
  removed(file: string): void;
}
