import type { MissedModules } from "../../domain/missed-modules.js";
import { DESCRIBE_KEY } from "../../domain/run/result-state.js";
import { PlanRequest, type ScanPlanView } from "../../domain/run/scan-plan.js";
import {
  type LiveRowFacts,
  settledMissedModules,
} from "../../domain/run/settled-missed-modules.js";
import type { SensorRow } from "../../domain/scan-plan.js";

export interface PlanPhases {
  readSensorRows(root: string): SensorRow[];
  readModules(root: string): string[];
  findSensorGaps(
    root: string,
    rows: SensorRow[],
    modules: string[],
    edited: string[],
    added: string[],
  ): { gaps: Record<string, string[]>; never: string[] };
  findDescribeGap(root: string, modules: string[]): string[] | null;
  findMissedModules(
    root: string,
    rows: SensorRow[],
    found: {
      scope: string[];
      gaps: Record<string, string[]>;
      never: string[];
      changed: string[];
    },
  ): MissedModules[];
  liveRowFacts?(root: string): LiveRowFacts;
}

export function planScan(
  phases: PlanPhases,
  request: PlanRequest,
): ScanPlanView {
  const root = request.repository;
  const rows = phases.readSensorRows(root);
  const all = phases.readModules(root);
  const modules = request.scope ?? all;
  const { gaps, never } = phases.findSensorGaps(
    root,
    rows,
    modules,
    request.changed,
    request.added,
  );
  const found = phases.findMissedModules(root, rows, {
    scope: modules,
    gaps,
    never,
    changed: request.changed,
  });
  const live = phases.liveRowFacts?.(root);
  const missed = live === undefined ? found : settledMissedModules(found, live);
  const describeGap = phases.findDescribeGap(root, modules);
  const gapsByRow = new Map(Object.entries(gaps));

  if (describeGap !== null) {
    gapsByRow.set(DESCRIBE_KEY, describeGap);
  }

  return {
    ...PlanRequest.planFor(
      request,
      rows,
      { gaps: gapsByRow, never: new Set(never) },
      all,
    ),
    missed,
  };
}
