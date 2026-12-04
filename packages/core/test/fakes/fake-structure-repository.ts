import type {
  RepositoryRoot,
  ScanLanguage,
  StructureRepository,
} from "../../src/index.js";
import { Repository } from "../../src/index.js";

export function cachePath(root: string, language: string): string {
  return `${root}/.recognizer/cache/scan.${language}.json`;
}

export class FakeStructureRepository implements StructureRepository {
  readonly scans = new Map<string, Repository>();

  unreadable = false;

  exists(): boolean {
    if (this.unreadable) {
      throw new Error("the scan document cannot be read");
    }

    return true;
  }

  read(root: RepositoryRoot): Repository {
    const prefix = `${root.value}/.recognizer/cache/scan.`;

    return Repository.join(
      [...this.scans.keys()]
        .filter((path) => path.startsWith(prefix))
        .sort()
        .flatMap((path) => this.scans.get(path) ?? []),
    );
  }

  save(
    root: RepositoryRoot,
    language: ScanLanguage,
    scanned: Repository,
  ): void {
    this.scans.set(cachePath(root.value, language.value), scanned);
  }

  discard(root: RepositoryRoot, language: ScanLanguage): boolean {
    return this.scans.delete(cachePath(root.value, language.value));
  }
}
