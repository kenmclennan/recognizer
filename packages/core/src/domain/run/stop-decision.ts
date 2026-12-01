import { isActive, type ScanRunRecord } from "./scan-run-record.js";

export type StopOwner = "any" | "app";

export type StopAction = "none" | "signal-group" | "signal-pid";

export type BackstopStep = "release" | "kill" | "wait";

export interface StopFacts {
  selfPid: number;
  runGroup: number | null;
  selfGroup: number | null;
}

export function leadsOwnGroup(run: ScanRunRecord, facts: StopFacts): boolean {
  if (facts.runGroup === null) {
    return true;
  }

  return facts.runGroup === run.pid && facts.runGroup !== facts.selfGroup;
}

export function decideStop(
  run: ScanRunRecord | null,
  facts: StopFacts,
  owner: StopOwner,
): StopAction {
  if (run === null || !isActive(run) || run.pid === facts.selfPid) {
    return "none";
  }

  if (owner === "app" && run.started_by !== "app") {
    return "none";
  }

  if (run.started_by === "app" || run.pgid === run.pid) {
    return leadsOwnGroup(run, facts) ? "signal-group" : "none";
  }

  return "signal-pid";
}

export function backstopStep(
  first: ScanRunRecord,
  now: ScanRunRecord | null,
  waitedMs: number,
  backstopMs: number,
  leadsGroup: boolean,
): BackstopStep {
  if (now === null || !isActive(now) || now.run_id !== first.run_id) {
    return "release";
  }

  if (waitedMs >= backstopMs) {
    return leadsGroup ? "kill" : "release";
  }

  return "wait";
}
