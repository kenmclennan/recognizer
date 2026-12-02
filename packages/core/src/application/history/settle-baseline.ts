import type { BaselineRepository } from "../../domain/history/baseline-repository.js";
import {
  type BaselineFlags,
  BaselineReport,
  Candidate,
  Ranked,
} from "../../domain/history/candidate.js";

export {
  identityKey,
  identityOfViolationId,
  violationId,
} from "../../domain/history/baseline.js";
export type {
  BaselineEntry,
  BaselineRepository,
  IdEntry,
  Identity,
} from "../../domain/history/baseline-repository.js";
export type {
  BaselineAction,
  BaselineFlags,
  GrownViolation,
  ReportedViolation,
} from "../../domain/history/candidate.js";
export { BaselineReport, Candidate, Ranked };

export function settleBaseline(
  baselines: BaselineRepository,
  flags: BaselineFlags,
  baselinePath: string,
  candidates: Candidate[],
  hiddenKeys: Set<string> = new Set(),
): { result: Ranked; report: BaselineReport } {
  const present = baselines.exists(baselinePath);
  const baseline = present ? baselines.read(baselinePath) : null;
  const pending = BaselineReport.beforeSettling(baselinePath, present, flags);
  const first = Ranked.of(candidates, baseline).withoutFixedKeys(hiddenKeys);
  const report = pending.after(flags, first);

  if (flags.init) {
    const entries = Candidate.baselineOf(candidates);

    baselines.write(baselinePath, entries);

    return { result: Ranked.of(candidates, entries), report };
  }

  if (report.action === "shrunk") {
    baselines.write(baselinePath, first.baselineAfterShrink(baseline));
  }

  return { result: first, report };
}
