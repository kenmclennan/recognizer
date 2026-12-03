import type { Repository } from "../../repository.js";
import type { TestImporter } from "../finding.entity.js";

export const SUMMARY_TEST_FILES = 3;

export const LIBRARY_API_HINT =
  "; a library can list its public API in warnings.orphan.entry_points";

export class TestImporters {
  private constructor(
    private readonly byModule: ReadonlyMap<string, readonly TestImporter[]>,
  ) {}

  static in(repository: Repository): TestImporters {
    const grouped = new Map<string, Map<string, Set<string>>>();

    for (const record of repository.testImports) {
      const files = grouped.get(record.to) ?? new Map<string, Set<string>>();
      const names = files.get(record.from) ?? new Set<string>();

      for (const name of record.names ?? []) {
        names.add(name);
      }

      files.set(record.from, names);
      grouped.set(record.to, files);
    }

    const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    const importers = new Map<string, TestImporter[]>();

    for (const [module, files] of grouped) {
      importers.set(
        module,
        [...files.keys()].sort(byCodeUnit).map((file) => ({
          file,
          names: [...(files.get(file) ?? [])].sort(byCodeUnit),
        })),
      );
    }

    return new TestImporters(importers);
  }

  importersOf(module: string): TestImporter[] {
    return [...(this.byModule.get(module) ?? [])];
  }
}
