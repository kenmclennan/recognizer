import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type {
  EventEntry,
  RunFailure,
} from "../shared/run-entry.value-object.js";

export interface EntryRead {
  readonly name: string;
  readonly outcome: "ok" | "failed" | "stopped";
  readonly reason?: string;
  readonly diagnosis?: Diagnosis;
}

export class EntryOutcome {
  constructor(private readonly entry: EntryRead) {}

  get ok(): boolean {
    return this.entry.outcome === "ok";
  }

  get failed(): boolean {
    return this.entry.outcome === "failed";
  }

  word(): string {
    return this.ok ? "ran" : this.entry.outcome;
  }

  reason(fallback: string): string {
    return this.entry.reason ?? fallback;
  }

  event(): EventEntry {
    const { name, outcome, reason, diagnosis } = this.entry;

    return {
      name,
      outcome,
      ...(reason === undefined ? {} : { reason }),
      ...(diagnosis === undefined ? {} : { diagnosis }),
    };
  }

  static firstFailed<T extends EntryRead>(
    entries: readonly T[],
  ): T | undefined {
    return entries.find((entry) => new EntryOutcome(entry).failed);
  }

  static failureOf(
    first: EntryRead | undefined,
    extract: boolean,
    exit: number,
  ): RunFailure {
    return {
      sensor: extract ? "scan" : (first?.name ?? "scan"),
      suite: first?.diagnosis?.suite ?? null,
      code: first?.diagnosis?.code ?? null,
      reason: first?.reason ?? `recognizer scan exited ${exit}`,
    };
  }
}
