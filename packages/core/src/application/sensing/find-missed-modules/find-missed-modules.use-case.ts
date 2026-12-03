import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { MissedModules } from "../../../domain/sensing/missed-modules.value-object.js";
import {
  MissedModulesSearch,
  type MissedSensor,
} from "../../../domain/sensing/missed-modules-search.value-object.js";
import type { SensorGapsFound } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureRepository } from "../../../domain/structure-repository.js";
import type { FindMissedModules } from "./find-missed-modules.port.js";

export interface FindMissedModulesPorts {
  structure: Pick<StructureRepository, "read">;
  findings: Pick<FindingsRepository, "readAll" | "readStructure">;
}

export class FindMissedModulesUseCase implements FindMissedModules {
  constructor(private readonly ports: FindMissedModulesPorts) {}

  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    found: SensorGapsFound,
  ): MissedModules[] {
    const repository = this.ports.structure.read(root.value);
    const stored = this.ports.findings.readAll(root);
    const document = this.ports.findings.readStructure(root);
    const sensors: MissedSensor[] = [];

    for (const row of rows.filter(({ registered }) => registered)) {
      const one = stored.find(({ name }) => name === row.name);

      if (one?.status === "read") {
        sensors.push({
          name: row.name,
          ...(one.document.excluded === undefined
            ? {}
            : { excluded: one.document.excluded.files }),
          ...(one.document.unowned === undefined
            ? {}
            : { unowned: one.document.unowned.files }),
        });
      }
    }

    const { extractions } = repository;

    return new MissedModulesSearch({
      scope: found.scope,
      scanned: new Set(repository.scannedHashes().keys()),
      gaps: found.gaps,
      never: found.never,
      changed: found.changed,
      structure: {
        document,
        commit: extractions[0]?.commit ?? null,
        modified: extractions.some(
          (extraction) => extraction.modified !== false,
        ),
        languageOf: new Map(
          repository.files.map(({ path, language }) => [path, language]),
        ),
      },
      sensors,
    }).found();
  }
}
