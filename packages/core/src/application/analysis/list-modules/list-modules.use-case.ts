import type { FindingNote } from "../../../domain/analysis/finding-text.value-object.js";
import type { Dependency } from "../../../domain/dependency.js";
import { Neighbours } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import type {
  ListModules,
  ModuleListing,
  ModuleQuery,
  ModuleRow,
  ModuleSort,
} from "./list-modules.port.js";

export class ListModulesUseCase implements ListModules {
  private static readonly KEYS: Record<ModuleSort, (row: ModuleRow) => number> =
    {
      id: () => 0,
      uses: (row) => row.uses,
      "used-by": (row) => row.usedBy,
      findings: (row) => row.findings,
    };

  list(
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
    const key = ListModulesUseCase.KEYS[query.sort];

    kept.sort((a, b) =>
      query.sort === "id"
        ? this.byId(a.id, b.id)
        : key(b) - key(a) || this.byId(a.id, b.id),
    );

    if (query.reverse) {
      kept.reverse();
    }

    return {
      total: all.length,
      rows: query.limit === null ? kept : kept.slice(0, query.limit),
    };
  }

  private byId(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
