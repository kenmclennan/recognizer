import type { FindingsRepository } from "../../domain/findings-repository.js";
import type { MissedModules } from "../../domain/missed-modules.js";
import type { SensorRow } from "../../domain/scan-plan.js";
import type { StructureRepository } from "../../domain/structure-repository.js";
import { type MissedSensor, missedModules } from "./missed-modules.js";

export function findMissedModules(
  ports: {
    structure: Pick<StructureRepository, "read">;
    findings: Pick<FindingsRepository, "readAll" | "readStructure">;
  },
  root: string,
  rows: readonly SensorRow[],
  found: {
    scope: string[];
    gaps: Record<string, string[]>;
    never: string[];
    changed: string[];
  },
): MissedModules[] {
  const repository = ports.structure.read(root);
  const stored = ports.findings.readAll(root);
  const document = ports.findings.readStructure(root);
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

  return missedModules({
    scope: found.scope,
    scanned: new Set(repository.scannedHashes().keys()),
    gaps: found.gaps,
    never: found.never,
    changed: found.changed,
    structure: {
      document,
      commit: extractions[0]?.commit ?? null,
      modified: extractions.some((extraction) => extraction.modified !== false),
      languageOf: new Map(
        repository.files.map(({ path, language }) => [path, language]),
      ),
    },
    sensors,
  });
}
