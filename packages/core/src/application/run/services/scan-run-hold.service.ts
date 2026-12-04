import { Instant } from "../../../domain/run/instant.value-object.js";
import type { RunGap } from "../../../domain/run/run.entity.js";
import type { ScanRun } from "../../../domain/run/scan-run.entity.js";
import type { ScanRunRepository } from "../../../domain/run/scan-run.repository.js";
import type { Clock } from "../../../domain/shared/clock.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  RunFailure,
  RunSummary,
} from "../../../domain/shared/run-entry.value-object.js";

export interface ScanRunHoldPorts {
  runs: Pick<ScanRunRepository, "save">;
  clock: Pick<Clock, "now">;
}

export class ScanRunHoldService {
  private crash: string | null = null;

  constructor(
    private readonly root: RepositoryRoot,
    private run: ScanRun,
    private readonly ports: ScanRunHoldPorts,
  ) {}

  running(): void {
    this.change(this.run.running());
  }

  detected(languages: readonly string[]): void {
    this.change(this.run.detected(languages));
  }

  refused(gaps: RunGap[], summary: RunSummary): void {
    this.change(this.run.refused(gaps, summary, this.endedAt()));
  }

  end(exit: number, failure: RunFailure | null, summary: RunSummary): void {
    this.change(this.run.ended(exit, failure, summary, this.endedAt()));
  }

  crashed(text: string): void {
    this.crash = text;
  }

  release(): void {
    this.change(this.run.crashed(this.crash, this.endedAt()));
  }

  stopped(exit: number): void {
    this.change(this.run.stopped(exit, this.endedAt()));
  }

  private endedAt(): string {
    return Instant.at(this.ports.clock.now()).iso();
  }

  private change(next: ScanRun): void {
    if (next === this.run) {
      return;
    }

    this.run = next;
    this.ports.runs.save(this.root, next);
  }
}
