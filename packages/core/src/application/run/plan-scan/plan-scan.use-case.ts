import {
  type PlanRequest,
  ScanPlans,
  type ScanPlanView,
} from "../../../domain/run/plan-request.value-object.js";
import { DESCRIBE_KEY } from "../../../domain/run/result-state.value-object.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { LiveRowFacts } from "../../../domain/run/settled-missed-modules.value-object.js";
import { SettledMissedModules } from "../../../domain/run/settled-missed-modules.value-object.js";
import type { MissedModules } from "../../../domain/sensing/missed-modules-search.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { PlanScan } from "./plan-scan.port.js";

export interface PlanPhases {
  readSensorRows(root: RepositoryRoot): SensorRow[];
  readModules(root: RepositoryRoot): string[];
  findSensorGaps(
    root: RepositoryRoot,
    rows: SensorRow[],
    modules: string[],
    edited: string[],
    added: string[],
  ): { gaps: Record<string, string[]>; never: string[] };
  findDescribeGap(root: RepositoryRoot, modules: string[]): string[] | null;
  findMissedModules(
    root: RepositoryRoot,
    rows: SensorRow[],
    found: {
      scope: string[];
      gaps: Record<string, string[]>;
      never: string[];
      changed: string[];
    },
  ): MissedModules[];
  liveRowFacts?(root: RepositoryRoot): LiveRowFacts;
}

export class PlanScanUseCase implements PlanScan {
  constructor(private readonly phases: PlanPhases) {}

  plan(request: PlanRequest): ScanPlanView {
    const { phases } = this;
    const root = RepositoryRoot.of(request.repository);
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
    const missed =
      live === undefined ? found : SettledMissedModules.of(live).settled(found);
    const describeGap = phases.findDescribeGap(root, modules);
    const gapsByRow = new Map(Object.entries(gaps));

    if (describeGap !== null) {
      gapsByRow.set(DESCRIBE_KEY, describeGap);
    }

    return {
      ...ScanPlans.of(
        rows,
        { gaps: gapsByRow, never: new Set(never) },
        all,
      ).planFor(request),
      missed,
    };
  }
}
