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
    modules: readonly string[],
    edited: readonly string[],
    added: readonly string[],
  ): { gaps: Record<string, string[]>; never: string[] };
  findDescribeGap(
    root: RepositoryRoot,
    modules: readonly string[],
  ): readonly string[] | null;
  findMissedModules(
    root: RepositoryRoot,
    rows: SensorRow[],
    found: {
      scope: readonly string[];
      gaps: Record<string, string[]>;
      never: string[];
      changed: readonly string[];
    },
  ): MissedModules[];
  liveRowFacts(root: RepositoryRoot): LiveRowFacts;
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
    const missed = SettledMissedModules.of(phases.liveRowFacts(root)).settled(
      found,
    );
    const describeGap = phases.findDescribeGap(root, modules);
    const gapsByRow = new Map<string, readonly string[]>(Object.entries(gaps));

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
