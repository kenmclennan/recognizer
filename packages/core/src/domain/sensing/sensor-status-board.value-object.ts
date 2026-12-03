import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type { SensorRefusal } from "../run/run-history.entity.js";
import type { SensorFindingsHeader } from "./recorded-run.value-object.js";
import type { SensorRowState } from "./sensor-row-state.value-object.js";
import type { SuiteStanding } from "./suite-standing.value-object.js";

export interface SensorRunStatus {
  readonly name: string;
  readonly status: SensorRowState;
  readonly reason?: string;
  readonly findings?: number;
  readonly modifiedMs?: number | null;
  readonly reported?: { readonly at: string; readonly commit: string };
  readonly notMeasured?: readonly string[];
  readonly commit?: string;
  readonly modified?: boolean;
  readonly stopped?: { readonly measured: number; readonly total: number };
  readonly partial?: { readonly measured: number; readonly total: number };
  readonly diagnosis?: Diagnosis;
  readonly refusal?: SensorRefusal;
  readonly measured?: {
    readonly inputs?: Readonly<Record<string, string>>;
    readonly tests?: string;
  };
  readonly suites?: readonly SuiteStanding[];
}

export interface SensorProblem {
  readonly name: string;
  readonly reason: string;
}

export interface SensorFindingsFile {
  readonly name: string;
  readonly document: SensorFindingsHeader;
  readonly modifiedMs: number | null;
  readonly findings: number;
  readonly suites?: readonly SuiteStanding[] | null;
}

export interface SensorStatusFacts {
  readonly problems: readonly SensorProblem[];
  readonly rows: Readonly<Record<string, SensorRowState>>;
  readonly held: readonly string[];
  readonly files: readonly SensorFindingsFile[];
  readonly refused: readonly SensorProblem[];
  readonly unreadable: Readonly<Record<string, string>>;
  readonly registered: readonly string[];
  readonly refusals: Readonly<Record<string, SensorRefusal>>;
}

export class SensorStatusBoard {
  constructor(private readonly facts: SensorStatusFacts) {}

  statuses(): SensorRunStatus[] {
    const statuses: SensorRunStatus[] = [
      ...this.facts.problems.map(
        ({ name, reason }): SensorRunStatus => ({
          name,
          status: "failed",
          reason,
        }),
      ),
      ...this.failed(),
      ...this.facts.files.map((file) => this.ranOrStale(file)),
    ];
    const listed = (name: string) =>
      statuses.some((status) => status.name === name);

    for (const state of ["not run", "off"] as const) {
      for (const [name, row] of Object.entries(this.facts.rows)) {
        if (row === state && !listed(name)) {
          statuses.push({ name, status: state });
        }
      }
    }

    for (const name of this.facts.registered) {
      if (!listed(name)) {
        statuses.push({ name, status: "not run" });
      }
    }

    return statuses.map((status) => this.withRefusal(status));
  }

  private failed(): SensorRunStatus[] {
    const { rows, files, refused, unreadable } = this.facts;

    return Object.entries(rows)
      .filter(
        ([name, state]) =>
          state === "failed" && !files.some((file) => file.name === name),
      )
      .map(([name]) => ({
        name,
        status: "failed",
        reason:
          refused.find((one) => one.name === name)?.reason ??
          unreadable[name] ??
          "could not be read",
      }));
  }

  private ranOrStale(file: SensorFindingsFile): SensorRunStatus {
    const { document } = file;
    const stale =
      this.facts.rows[file.name] === "stale" &&
      this.facts.held.includes(file.name);

    return {
      name: file.name,
      status: stale ? "stale" : "ran",
      measured: {
        ...(document.inputs !== undefined ? { inputs: document.inputs } : {}),
        ...(document.tests !== undefined ? { tests: document.tests } : {}),
      },
      findings: file.findings,
      modifiedMs: file.modifiedMs,
      commit: document.commit,
      ...(document.stopped !== undefined ? { stopped: document.stopped } : {}),
      ...(document.partial !== undefined ? { partial: document.partial } : {}),
      ...(document.diagnosis !== undefined
        ? { diagnosis: document.diagnosis }
        : {}),
      ...(file.suites != null ? { suites: file.suites } : {}),
      ...(document.reportedAt !== undefined &&
      !this.facts.registered.includes(file.name)
        ? { reported: { at: document.reportedAt, commit: document.commit } }
        : {}),
    };
  }

  private withRefusal(status: SensorRunStatus): SensorRunStatus {
    const refusal = this.facts.refusals[status.name];

    return status.status !== "failed" && refusal !== undefined
      ? { ...status, refusal }
      : status;
  }
}
