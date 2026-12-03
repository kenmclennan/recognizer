import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import { TimedEntry } from "../run/run-record.value-object.js";
import type { EntryWork, RunEntry } from "../shared/run-entry.value-object.js";
import type { RecordedRun } from "./recorded-run.value-object.js";
import type { Spawned } from "./sensors.port.js";

export interface SensorTiming {
  readonly began: number;
  readonly finished: number;
  readonly modules: number;
}

export class SensorEnding {
  private constructor(
    private readonly name: string,
    private readonly run: Spawned,
    private readonly runsTests: boolean,
    readonly reason: string | null,
    private readonly diagnosis: Diagnosis | undefined,
    private readonly incomplete: boolean,
    private readonly work: EntryWork | undefined,
  ) {}

  static of(name: string, run: Spawned, runsTests: boolean): SensorEnding {
    const { reason, diagnosis, status } = run;
    const failed =
      reason !== null &&
      diagnosis !== null &&
      status !== null &&
      status !== 0 &&
      reason !== "timed out";

    return new SensorEnding(
      name,
      run,
      runsTests,
      failed ? diagnosis.line : reason,
      diagnosis ?? undefined,
      false,
      undefined,
    );
  }

  sound(): boolean {
    return this.reason === null;
  }

  failedUnlessAlready(reason: string | null): SensorEnding {
    return this.with(this.reason ?? reason);
  }

  recorded(recorded: RecordedRun, reported: boolean): SensorEnding {
    const { work } = recorded;

    return new SensorEnding(
      this.name,
      this.run,
      this.runsTests,
      this.reason,
      reported ? (this.run.diagnosis ?? undefined) : recorded.diagnosis,
      recorded.incomplete,
      work === undefined
        ? undefined
        : { unit: work.unit, performed: work.performed },
    );
  }

  entry(timing: SensorTiming): RunEntry {
    const { run } = this;
    const reason = this.finalReason();
    const fixedFrom =
      run.firstWorked ?? (this.runsTests ? timing.finished : null);

    return TimedEntry.of(this.name, {
      command: run.command,
      status: run.status,
      stderr: run.stderr,
      duration_ms: timing.finished - timing.began,
      modules: timing.modules,
      ...(fixedFrom === null ? {} : { fixed_ms: fixedFrom - timing.began }),
      ...(this.incomplete ? { incomplete: true } : {}),
      ...(this.work === undefined ? {} : { work: this.work }),
      ...(reason === null ? { suites: run.suites } : {}),
      ...(reason === null ? {} : { reason }),
      ...(run.stopped === true ? { stopped: true } : {}),
      ...(this.diagnosis === undefined ? {} : { diagnosis: this.diagnosis }),
    }).entry();
  }

  line(): string | null {
    const reason = this.finalReason();

    if (this.run.stopped === true) {
      return `stopped ${this.name}\n`;
    }

    return reason === null ? null : `failed ${this.name}: ${reason}\n`;
  }

  private finalReason(): string | null {
    return this.reason === null && this.diagnosis?.unmeasured === true
      ? this.diagnosis.line
      : this.reason;
  }

  private with(reason: string | null): SensorEnding {
    return new SensorEnding(
      this.name,
      this.run,
      this.runsTests,
      reason,
      this.diagnosis,
      this.incomplete,
      this.work,
    );
  }
}
