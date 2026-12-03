import { EntryOutcome } from "../../../domain/run/entry-outcome.value-object.js";
import type {
  PhaseRecorder,
  RecordedPhase,
} from "../../../domain/run/phase-recorder.port.js";
import type { RunLog } from "../../../domain/run/run-log.repository.js";
import type { ScanSink } from "../../../domain/run/scan-sink.port.js";
import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  EventEntry,
  PhaseName,
  RunEntry,
  RunPhase,
  RunSummary,
  SkippedPhase,
} from "../../../domain/shared/run-entry.value-object.js";

export class RunRecorderService implements PhaseRecorder {
  failed = false;
  readonly removedFiles: string[] = [];
  readonly skipped: SkippedPhase[] = [];
  private readonly phases: RecordedPhase[] = [];
  private readonly summary = new Map<PhaseName, EventEntry[]>();

  constructor(
    private readonly sink: ScanSink,
    readonly runLog: RunLog | null,
  ) {}

  start(phase: PhaseName): RecordedPhase {
    const one: RecordedPhase = { phase, entries: [] };

    this.phases.push(one);
    this.summary.set(phase, []);
    this.sink.emit({ type: "phase-started", phase });

    return one;
  }

  entry(
    phase: RecordedPhase,
    entry: RunEntry,
    extra: Partial<EventEntry> = {},
    file?: string,
  ): void {
    const outcome = new EntryOutcome(entry);
    const shown = { ...outcome.event(), ...extra };

    phase.entries.push(entry);
    this.summary.get(phase.phase)?.push(shown);
    this.runLog?.update(this.recorded());

    this.sink.emit({
      type: "entry",
      phase: phase.phase,
      entry: shown,
      ...(file === undefined ? {} : { file }),
    });

    if (outcome.failed) {
      this.failed = true;
    }
  }

  timed(phase: RecordedPhase, durationMs: number): void {
    const at = this.phases.indexOf(phase);

    if (at !== -1) {
      this.phases[at] = { ...phase, duration_ms: durationMs };
    }
  }

  skip(phase: string, reason: string): void {
    this.skipped.push({ phase, reason });
    this.runLog?.skip({ phase, reason });
  }

  removed(file: string): void {
    this.removedFiles.push(file);
  }

  recorded(): RunPhase[] {
    return this.phases;
  }

  ranSummary(commit: CommitId | null): RunSummary {
    return {
      commit: commit?.value ?? null,
      ran: this.phases
        .filter((one) => (this.summary.get(one.phase) ?? []).length > 0)
        .map((one) => one.phase),
    };
  }

  summaryEvent(
    exit: 0 | 1 | 4,
    root: RepositoryRoot,
    commit: CommitId | null,
    modified: boolean | null,
  ): void {
    this.sink.emit({
      type: "summary",
      repository: root.value,
      commit: commit?.value ?? null,
      modified,
      exit,
      phases: this.phases.map((one) => ({
        phase: one.phase,
        entries: this.summary.get(one.phase) ?? [],
      })),
      removed: this.removedFiles,
      skipped: this.skipped,
      log: this.runLog?.id() ?? null,
    });
  }

  firstFailedIsExtract(): boolean {
    const failed = this.firstFailed();

    return (
      failed !== undefined &&
      (this.summary.get("extract") ?? []).includes(failed)
    );
  }

  firstFailed(): EventEntry | undefined {
    return EntryOutcome.firstFailed(
      this.phases.flatMap((one) => this.summary.get(one.phase) ?? []),
    );
  }
}
