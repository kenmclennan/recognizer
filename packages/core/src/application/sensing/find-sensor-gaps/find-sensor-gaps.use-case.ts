import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { TestsDigest } from "../../../domain/analysis/tests-digest.value-object.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import { SensorCoverage } from "../../../domain/sensing/sensor-coverage.value-object.js";
import { Staleness } from "../../../domain/sensing/staleness.value-object.js";
import { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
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
    const repository = this.ports.structure.read(root);
    const measured = rows
      .filter(({ registered }) => registered)
      .map((row) => ({
        row,
        found: this.ports.findings.measuredOf(root, PluginName.of(row.name)),
      }));
    const digest = measured.some(({ found }) => found?.tests !== undefined)
      ? this.ports.tests.current(root.value).value()
      : null;
    const staleness = new Staleness(repository, digest, edited);
    const coverage = new SensorCoverage(repository, modules, added);
    const gaps: Record<string, string[]> = {};
    const never: string[] = [];

    for (const { row, found } of measured) {
      gaps[row.name] = coverage.gap(found, staleness, row.scoped);

      if (coverage.neverRun(found)) {
        never.push(row.name);
      }
    }

    return { gaps, never };
  }
}
