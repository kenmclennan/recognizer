import type { FindingNote } from "../../../domain/analysis/finding-text.value-object.js";
import type { FileKind } from "../../../domain/file.js";
import type { Repository } from "../../../domain/repository.js";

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

export interface ListModules {
  list(
    repository: Repository,
    findings: ReadonlyMap<string, readonly FindingNote[]>,
    query: ModuleQuery,
  ): ModuleListing;
}
