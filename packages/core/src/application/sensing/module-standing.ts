import { findingsStanding } from "../../domain/finding-order.js";
import {
  type FindingNote,
  findingsByModuleFrom,
} from "../../domain/finding-text.js";
import type { Principle } from "../../domain/principles.js";
import type { SensorFindings } from "../../domain/sensor-findings.js";

export type HealthDisc = "red" | "amber" | "grey" | "green";

export type ModuleStanding = { disc: HealthDisc; findings: FindingNote[] };

export function moduleStandings(input: {
  modules: readonly string[];
  documents: readonly SensorFindings[];
  measured: ReadonlySet<string>;
  published: readonly Principle[];
}): Record<string, ModuleStanding> {
  const byModule = findingsByModuleFrom([...input.documents], input.published);
  const standings: Record<string, ModuleStanding> = {};

  for (const id of new Set(input.modules)) {
    const findings = byModule.get(id) ?? [];
    const disc: HealthDisc =
      findingsStanding(findings).level === "violation"
        ? "red"
        : findings.length > 0
          ? "amber"
          : input.measured.has(id)
            ? "green"
            : "grey";

    if (disc !== "grey" || findings.length > 0) {
      standings[id] = { disc, findings };
    }
  }

  return standings;
}
