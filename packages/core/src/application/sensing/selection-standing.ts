import type { Finding } from "../../domain/finding.js";
import {
  type FindingsLevel,
  findingsStanding,
} from "../../domain/finding-order.js";
import type { FindingNote } from "../../domain/finding-text.js";
import { Folder } from "../../domain/folder.js";
import type { ModuleStanding } from "../../domain/module-standing.js";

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
