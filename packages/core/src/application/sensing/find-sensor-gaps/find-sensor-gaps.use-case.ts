import type { FindingsRepository } from "../../../domain/findings-repository.js";
import { buildFreshness } from "../../../domain/freshness.js";
import type { SensorRow } from "../../../domain/scan-plan.js";
import { FreshnessScope } from "../../../domain/sensing/sensor-freshness.value-object.js";
import type { SensorGaps } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";
import type { FindSensorGaps } from "./find-sensor-gaps.port.js";

export interface FindSensorGapsPorts {
  structure: Pick<StructureRepository, "read">;
  findings: Pick<FindingsRepository, "measuredOf">;
  tests: { current(root: string): string | null };
}

export class FindSensorGapsUseCase implements FindSensorGaps {
  constructor(private readonly ports: FindSensorGapsPorts) {}

  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    modules: string[],
    edited: readonly string[] = [],
    added: readonly string[] = [],
  ): SensorGaps {
    const repository = this.ports.structure.read(root.value);
    const measured = rows
      .filter(({ registered }) => registered)
      .map((row) => ({
        row,
        found: this.ports.findings.measuredOf(root.value, row.name),
      }));
    const digest = measured.some(({ found }) => found?.tests !== undefined)
      ? this.ports.tests.current(root.value)
      : null;
    const scope = FreshnessScope.of(
      modules,
      repository,
      buildFreshness(repository, digest),
      edited,
      added,
    );
    const gapModules = [...modules, ...scope.addedModules()];
    const gaps: Record<string, string[]> = {};
    const never: string[] = [];

    for (const { row, found } of measured) {
      const result = scope.freshnessOf(found, row.scoped);

      gaps[row.name] = FreshnessScope.gapOf(result, gapModules);

      if (result.kind === "never-run") {
        never.push(row.name);
      }
    }

    return { gaps, never };
  }
}
