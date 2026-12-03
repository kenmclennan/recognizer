import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type {
  EntrySuite,
  EntryWork,
  RunEntry,
  RunPhase,
  SkippedPhase,
} from "../shared/run-entry.value-object.js";
import { Instant } from "./instant.value-object.js";

export type RunKind = "scan" | "sense" | "describe" | "measure" | "setup";

export interface RunRecord {
  readonly log_version: 1;
  readonly kind: RunKind;
  readonly started: string;
  readonly finished: string | null;
  readonly by: string;
  readonly run_id?: string;
  readonly arguments: readonly string[];
  readonly outcome: "ok" | "failed" | "running" | "stopped";
  readonly exit: 0 | 1;
  readonly entries?: readonly RunEntry[];
  readonly phases?: readonly RunPhase[];
  readonly skipped?: readonly SkippedPhase[];
}

export interface EntryTiming {
  readonly command: readonly string[];
  readonly status: number | null;
  readonly stderr: string;
  readonly duration_ms: number;
  readonly reason?: string;
  readonly stopped?: boolean;
  readonly diagnosis?: Diagnosis;
  readonly modules?: number;
  readonly fixed_ms?: number;
  readonly incomplete?: boolean;
  readonly work?: EntryWork;
  readonly suites?: readonly EntrySuite[];
}

export const STDERR_LIMIT = 8192;

export const REASON_LIMIT = 8192;

const BY_LIMIT = 64;

export class BoundedText {
  private constructor(private readonly text: string) {}

  static of(text: string): BoundedText {
    return new BoundedText(text);
  }

  reason(): string {
    const trimmed = this.text.trimEnd();

    if (trimmed.length <= REASON_LIMIT) {
      return trimmed;
    }

    let start = trimmed.length - REASON_LIMIT;
    const first = trimmed.charCodeAt(start);

    if (first >= 0xdc00 && first <= 0xdfff) {
      start += 1;
    }

    return trimmed.slice(start);
  }

  stderr(): {
    stderr: string;
    truncated: boolean;
  } {
    const trimmed = this.text.trimEnd();

    return trimmed.length > STDERR_LIMIT
      ? {
          stderr: trimmed.slice(trimmed.length - STDERR_LIMIT),
          truncated: true,
        }
      : { stderr: trimmed, truncated: false };
  }
}

export class RunAsker {
  private constructor(
    private readonly by: string | undefined,
    private readonly user: string | undefined,
    private readonly login: string | undefined,
  ) {}

  static of(
    by: string | undefined,
    user: string | undefined,
    login: string | undefined,
  ): RunAsker {
    return new RunAsker(by, user, login);
  }

  name(): string {
    const { by, user, login } = this;

    if (by !== undefined) {
      return by.trim().slice(0, BY_LIMIT);
    }

    return user !== undefined && user !== ""
      ? user
      : login !== undefined && login !== ""
        ? login
        : "unknown";
  }
}

export class TimedEntry {
  private constructor(
    private readonly name: string,
    private readonly timing: EntryTiming,
  ) {}

  static of(name: string, timing: EntryTiming): TimedEntry {
    return new TimedEntry(name, timing);
  }

  entry(): RunEntry {
    const { name, timing } = this;
    const { stderr, truncated } = BoundedText.of(timing.stderr).stderr();
    const ok = timing.reason === undefined;
    return {
      name,
      command: [...timing.command],
      status: timing.status,
      outcome: ok ? "ok" : timing.stopped === true ? "stopped" : "failed",
      duration_ms: timing.duration_ms,
      stderr,
      ...(timing.reason === undefined ? {} : { reason: timing.reason }),
      ...(timing.diagnosis === undefined
        ? {}
        : { diagnosis: timing.diagnosis }),
      ...(truncated ? { stderr_truncated: true as const } : {}),
      ...(timing.modules === undefined ? {} : { modules: timing.modules }),
      ...(timing.fixed_ms === undefined ? {} : { fixed_ms: timing.fixed_ms }),
      ...(timing.incomplete === true ? { incomplete: true as const } : {}),
      ...(timing.work === undefined ? {} : { work: timing.work }),
      ...(timing.suites !== undefined && timing.suites.length > 0
        ? { suites: [...timing.suites] }
        : {}),
    };
  }
}

export class RunRecords {
  private constructor(readonly record: RunRecord) {}

  static finished(input: {
    kind: RunKind;
    startedAt: number;
    finishedAt: number;
    by: string;
    arguments: string[];
    entries: RunEntry[];
    crashed?: boolean;
    stopped?: boolean;
  }): RunRecords {
    const stopped = input.stopped === true;
    const failed =
      input.crashed === true ||
      input.entries.some((entry) => entry.outcome === "failed");

    return new RunRecords({
      log_version: 1,
      kind: input.kind,
      started: Instant.at(input.startedAt).iso(),
      finished: Instant.at(input.finishedAt).iso(),
      by: input.by,
      arguments: input.arguments,
      outcome: stopped ? "stopped" : failed ? "failed" : "ok",
      exit: stopped || failed ? 1 : 0,
      entries: input.entries,
    });
  }

  static running(input: {
    kind: RunKind;
    startedAt: number;
    by: string;
    arguments: string[];
    entries: RunEntry[];
  }): RunRecords {
    return new RunRecords({
      log_version: 1,
      kind: input.kind,
      started: Instant.at(input.startedAt).iso(),
      finished: null,
      by: input.by,
      arguments: input.arguments,
      outcome: "running",
      exit: 0,
      entries: input.entries,
    });
  }

  static phased(input: {
    startedAt: number;
    finishedAt: number | null;
    by: string;
    arguments: string[];
    phases: RunPhase[];
    skipped: SkippedPhase[];
    refused?: boolean;
    stopped?: boolean;
    runId?: string;
  }): RunRecords {
    const running = input.finishedAt === null;
    const stopped = input.stopped === true;
    const failed =
      input.refused === true ||
      input.phases.some((phase) =>
        phase.entries.some((entry) => entry.outcome === "failed"),
      );

    return new RunRecords({
      log_version: 1,
      kind: "scan",
      started: Instant.at(input.startedAt).iso(),
      finished:
        input.finishedAt === null ? null : Instant.at(input.finishedAt).iso(),
      by: input.by,
      ...(input.runId === undefined ? {} : { run_id: input.runId }),
      arguments: input.arguments,
      outcome: running
        ? "running"
        : stopped
          ? "stopped"
          : failed
            ? "failed"
            : "ok",
      exit: running ? 0 : stopped || failed ? 1 : 0,
      phases: input.phases,
      ...(input.skipped.length === 0 ? {} : { skipped: [...input.skipped] }),
    });
  }
}
