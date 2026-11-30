import type { Dependency } from "../../domain/dependency.js";
import type { FileKind } from "../../domain/file.js";
import type { FindingNote } from "../../domain/finding-text.js";
import { Neighbours } from "../../domain/neighbours.js";
import type { Repository } from "../../domain/repository.js";

export const MODULE_SORTS = ["id", "uses", "used-by", "findings"] as const;

export type ModuleSort = (typeof MODULE_SORTS)[number];

export interface ModuleQuery {
  folder?: string;
  withFindings: boolean;
  minUses: number | null;
  minUsedBy: number | null;
  sort: ModuleSort;
  reverse: boolean;
  limit: number | null;
}

export interface ModuleRow {
  id: string;
  kind: FileKind | undefined;
  uses: number;
  usedBy: number;
  findings: number;
}

export interface ModuleListing {
  total: number;
  rows: ModuleRow[];
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const KEYS: Record<ModuleSort, (row: ModuleRow) => number> = {
  id: () => 0,
  uses: (row) => row.uses,
  "used-by": (row) => row.usedBy,
  findings: (row) => row.findings,
};

export function listModules(
  repository: Repository,
  findings: ReadonlyMap<string, readonly FindingNote[]>,
  query: ModuleQuery,
): ModuleListing {
  const modules = Neighbours.moduleNames(repository);
  const sets = Neighbours.neighbourSets(
    repository.dependencies.filter((one: Dependency) => one.countsAsEdge),
    new Set(modules),
  );
  const folder = query.folder?.replace(/\/+$/, "");
  const all: ModuleRow[] = modules.map((id) => {
    const counts = Neighbours.moduleCounts(sets, id);

    return {
      id,
      kind: repository.file(id)?.kind,
      uses: counts.uses,
      usedBy: counts.usedBy,
      findings: findings.get(id)?.length ?? 0,
    };
  });
  const kept = all.filter(
    (row) =>
      (folder === undefined || Neighbours.under(row.id, folder)) &&
      (!query.withFindings || row.findings > 0) &&
      (query.minUses === null || row.uses >= query.minUses) &&
      (query.minUsedBy === null || row.usedBy >= query.minUsedBy),
  );
  const key = KEYS[query.sort];

  kept.sort((a, b) =>
    query.sort === "id"
      ? byId(a.id, b.id)
      : key(b) - key(a) || byId(a.id, b.id),
  );

  if (query.reverse) {
    kept.reverse();
  }

  return {
    total: all.length,
    rows: query.limit === null ? kept : kept.slice(0, query.limit),
  };
}
