import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import { Freshness } from "../../../domain/analysis/freshness.value-object.js";
import type { TestsDigest } from "../../../domain/analysis/tests-digest.value-object.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import { FreshnessScope } from "../../../domain/sensing/sensor-freshness.value-object.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";
import type { FindSensorGaps, SensorGaps } from "./find-sensor-gaps.port.js";

export interface FindSensorGapsPorts {
  structure: Pick<StructureRepository, "read">;
  findings: Pick<FindingsRepository, "measuredOf">;
  tests: { current(root: string): TestsDigest };
}

export class FindSensorGapsUseCase implements FindSensorGaps {
  constructor(private readonly ports: FindSensorGapsPorts) {}

  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    modules: readonly string[],
    edited: readonly string[] = [],
    added: readonly string[] = [],
  ): SensorGaps {
    const repository = this.ports.structure.read(root.value);
    const measured = rows
      .filter(({ registered }) => registered)
      .map((row) => ({
        row,
        found: this.ports.findings.measuredOf(root, PluginName.of(row.name)),
      }));
    const digest = measured.some(({ found }) => found?.tests !== undefined)
      ? this.ports.tests.current(root.value).value()
      : null;
    const scope = FreshnessScope.of(
      modules,
      repository,
      new Freshness(repository, digest),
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
