import { DocumentCommit } from "../../../domain/analysis/document-commit.value-object.js";
import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { SensorRow } from "../../../domain/run/scan-plan.value-object.js";
import type { StructureRepository } from "../../../domain/scanning/structure.repository.js";
import type { MissedModules } from "../../../domain/sensing/missed-modules-search.value-object.js";
import {
  MissedModulesSearch,
  type MissedSensor,
} from "../../../domain/sensing/missed-modules-search.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  FindMissedModules,
  SensorGapsFound,
} from "./find-missed-modules.port.js";

export interface FindMissedModulesPorts {
  structure: Pick<StructureRepository, "read">;
  findings: Pick<FindingsRepository, "readAll">;
}

export class FindMissedModulesUseCase implements FindMissedModules {
  constructor(private readonly ports: FindMissedModulesPorts) {}

  find(
    root: RepositoryRoot,
    rows: readonly SensorRow[],
    found: SensorGapsFound,
  ): MissedModules[] {
    const repository = this.ports.structure.read(root);
    const stored = this.ports.findings.readAll(root);
    const sensors: MissedSensor[] = [];

    for (const row of rows.filter(({ registered }) => registered)) {
      const one = stored.find(({ name }) => name === row.name);

      if (one?.status === "read") {
        const { document } = one;

        sensors.push({
          name: row.name,
          ...(document.excluded === undefined
            ? {}
            : { excluded: document.excluded.files }),
          ...(document.unowned === undefined
            ? {}
            : { unowned: document.unowned.files }),
          ...(document.unknownFiles === undefined
            ? {}
            : {
                unknown: {
                  commit: DocumentCommit.of(document.commit),
                  modified: document.modified,
                  languages: document.unknownFiles.languages,
                  files: document.unknownFiles.files,
                },
              }),
        });
      }
    }

    const { extractions } = repository;
    const scanned = extractions[0]?.commit ?? null;

    return new MissedModulesSearch({
      scope: found.scope,
      scanned: new Set(repository.scannedHashes().keys()),
      gaps: found.gaps,
      never: found.never,
      changed: found.changed,
      scan: {
        commit: scanned === null ? null : DocumentCommit.of(scanned),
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
