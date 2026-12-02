import type { Finding } from "./finding.js";
import { type FindingsLevel, findingsStanding } from "./finding-order.js";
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

export type SelectionStanding = {
  count: number;
  violations: number;
  level: FindingsLevel;
};

export type SelectionStandings = {
  repository: SelectionStanding;
  byPath: Record<string, SelectionStanding>;
};

export function emptySelectionStandings(): SelectionStandings {
  return {
    repository: { count: 0, violations: 0, level: "none" },
    byPath: {},
  };
}

function standingOf(notes: readonly FindingNote[]): SelectionStanding {
  const { violations, level } = findingsStanding(notes);

  return { count: notes.length, violations, level };
}

export function selectionStandings(input: {
  modules: readonly string[];
  standings: Readonly<Record<string, ModuleStanding>>;
  visible: readonly (readonly Finding[])[];
}): SelectionStandings {
  const notesByPath = new Map<string, FindingNote[]>();

  for (const id of new Set(input.modules)) {
    const notes = input.standings[id]?.findings ?? [];

    if (notes.length === 0) {
      continue;
    }

    notesByPath.set(id, [...notes]);

    for (const folder of Folder.chainOf(id)) {
      const held = notesByPath.get(folder.path) ?? [];

      held.push(...notes);
      notesByPath.set(folder.path, held);
    }
  }

  const byPath: Record<string, SelectionStanding> = {};

  for (const [path, notes] of notesByPath) {
    byPath[path] = standingOf(notes);
  }

  const records = input.visible.flat();
  const { violations, level } = findingsStanding(records);

  return {
    repository: { count: records.length, violations, level },
    byPath,
  };
}
