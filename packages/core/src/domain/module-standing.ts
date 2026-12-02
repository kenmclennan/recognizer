import { findingsStanding } from "./finding-order.js";
import { type FindingNote, findingsByModuleFrom } from "./finding-text.js";
import { Folder } from "./folder.js";
import type { Principle } from "./principles.js";
import type { SensorFindings } from "./sensor-findings.js";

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

const DISC_RANK: Record<HealthDisc, number> = {
  green: 0,
  grey: 1,
  amber: 2,
  red: 3,
};

export function worstDisc(discs: readonly HealthDisc[]): HealthDisc {
  let worst: HealthDisc = "green";

  for (const disc of discs) {
    if (DISC_RANK[disc] > DISC_RANK[worst]) {
      worst = disc;
    }
  }

  return worst;
}

export function folderStandings(input: {
  modules: readonly string[];
  standings: Readonly<Record<string, ModuleStanding>>;
}): Record<string, HealthDisc> {
  const under = new Map<string, HealthDisc[]>();

  for (const id of new Set(input.modules)) {
    const disc = input.standings[id]?.disc ?? "grey";

    for (const folder of Folder.chainOf(id)) {
      const discs = under.get(folder.path) ?? [];

      discs.push(disc);
      under.set(folder.path, discs);
    }
  }

  const folders: Record<string, HealthDisc> = {};

  for (const [path, discs] of under) {
    folders[path] = worstDisc(discs);
  }

  return folders;
}
