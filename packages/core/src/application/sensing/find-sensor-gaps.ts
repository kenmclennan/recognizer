import type { FindingsRepository } from "../../domain/findings-repository.js";
import { buildFreshness } from "../../domain/freshness.js";
import type { SensorRow } from "../../domain/scan-plan.js";
import type { StructureRepository } from "../../domain/structure-repository.js";
import {
  addedInScope,
  freshnessScope,
  gapOf,
  sensorFreshness,
} from "./sensor-freshness.js";

export interface SensorGaps {
  gaps: Record<string, string[]>;
  never: string[];
}

export function findSensorGaps(
  ports: {
    structure: Pick<StructureRepository, "read">;
    findings: Pick<FindingsRepository, "measuredOf">;
    tests: { current(root: string): string | null };
  },
  root: string,
  rows: readonly SensorRow[],
  modules: string[],
  edited: readonly string[] = [],
  added: readonly string[] = [],
): SensorGaps {
  const repository = ports.structure.read(root);
  const registered = rows.filter(({ registered }) => registered);
  const measured = registered.map((row) => ({
    row,
    found: ports.findings.measuredOf(root, row.name),
  }));
  const digest = measured.some(({ found }) => found?.tests !== undefined)
    ? ports.tests.current(root)
    : null;
  const freshness = buildFreshness(repository, digest);
  const scope = freshnessScope(modules, repository, freshness, edited, added);
  const gapModules = [...modules, ...addedInScope(scope)];
  const gaps: Record<string, string[]> = {};
  const never: string[] = [];

  for (const { row, found } of measured) {
    const result = sensorFreshness(scope, found, row.scoped);

    gaps[row.name] = gapOf(result, gapModules);

    if (result.kind === "never-run") {
      never.push(row.name);
    }
  }

  return { gaps, never };
}
