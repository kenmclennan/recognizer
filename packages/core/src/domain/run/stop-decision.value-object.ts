import {
  type ScanRunRecord,
  ScanRunRecords,
} from "./scan-run-record.entity.js";

export type StopOwner = "any" | "app";

export type StopAction = "none" | "signal-group" | "signal-pid";

export type BackstopStep = "release" | "kill" | "wait";

export interface StopFacts {
  readonly selfPid: number;
  readonly runGroup: number | null;
  readonly selfGroup: number | null;
}

export class StopDecision {
  private constructor(private readonly facts: StopFacts) {}

  static of(facts: StopFacts): StopDecision {
    return new StopDecision(facts);
  }

  leadsOwnGroup(run: ScanRunRecord): boolean {
    const { facts } = this;

    if (facts.runGroup === null) {
      return true;
    }

    return facts.runGroup === run.pid && facts.runGroup !== facts.selfGroup;
  }

  decide(run: ScanRunRecord | null, owner: StopOwner): StopAction {
    const { facts } = this;

    if (
      run === null ||
      !ScanRunRecords.of(run).isActive() ||
      run.pid === facts.selfPid
    ) {
      return "none";
    }

    if (owner === "app" && run.started_by !== "app") {
      return "none";
    }

    if (run.started_by === "app" || run.pgid === run.pid) {
      return this.leadsOwnGroup(run) ? "signal-group" : "none";
    }

    return "signal-pid";
  }

  backstopStep(
    first: ScanRunRecord,
    now: ScanRunRecord | null,
    waitedMs: number,
    backstopMs: number,
  ): BackstopStep {
    if (
      now === null ||
      !ScanRunRecords.of(now).isActive() ||
      now.run_id !== first.run_id
    ) {
      return "release";
    }

    if (waitedMs >= backstopMs) {
      return this.leadsOwnGroup(first) ? "kill" : "release";
    }

    return "wait";
  }
}
