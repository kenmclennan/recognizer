import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunFailure } from "../shared/run-entry.value-object.js";
import type { RunScope } from "../shared/run-scope.value-object.js";
import type { RunGap, RunReport, RunStarter } from "./run.entity.js";

export type MarkerPhase =
  | "checking"
  | "refused"
  | "running"
  | "finished"
  | "failed"
  | "stopped";

export interface MarkerFacts {
  readonly runId: string;
  readonly startedBy: RunStarter;
  readonly startedAt: string;
  readonly scope: RunScope;
  readonly sensors: readonly string[];
  readonly describe: boolean;
  readonly suites: Readonly<Record<string, string[]>>;
  readonly phase: MarkerPhase;
  readonly endedAt: string | null;
  readonly exit: number | null;
  readonly gaps: readonly RunGap[];
  readonly failure: RunFailure | null;
  readonly ran: readonly string[] | null;
}

export type ActiveRunRead =
  | { kind: "none" }
  | { kind: "unreadable"; reason: string }
  | { kind: "live"; record: MarkerFacts; reports: RunReport[]; offset: number }
  | {
      kind: "ended";
      record: MarkerFacts;
      reports: RunReport[];
      offset: number;
    }
  | {
      kind: "killed";
      record: MarkerFacts;
      reports: RunReport[];
      offset: number;
    };

export interface ReadCursor {
  readonly runId: string;
  readonly offset: number;
}

export interface ActiveRunRepository {
  read(root: RepositoryRoot, from: ReadCursor | null): ActiveRunRead;
  settleKilled(root: RepositoryRoot, record: MarkerFacts): void;
}
