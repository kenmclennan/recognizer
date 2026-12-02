import {
  CachedScans,
  type CachedScansState,
} from "../../../domain/scanning/cached-scans.value-object.js";
import type { ScannerQueries } from "../../../domain/scanning/scanners.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadCachedScans } from "./read-cached-scans.port.js";

export class ReadCachedScansUseCase implements ReadCachedScans {
  constructor(
    private readonly scanners: Pick<
      ScannerQueries,
      "readCached" | "currentHash"
    >,
    private readonly git: Pick<Git, "commit" | "dirtyPaths">,
  ) {}

  stateOf(
    root: RepositoryRoot,
    languages: readonly string[],
  ): CachedScansState {
    const scans = CachedScans.of(
      languages.map((language) => this.scanners.readCached(root, language)),
    );

    if (scans.repository() === null) {
      return scans.stateIn({
        head: null,
        dirtyPaths: null,
        hashOf: () => null,
      });
    }

    const head = this.git.commit(root);

    return scans.stateIn({
      head,
      dirtyPaths: head === null ? null : this.git.dirtyPaths(root),
      hashOf: (file) => this.scanners.currentHash(root, file),
    });
  }
}
