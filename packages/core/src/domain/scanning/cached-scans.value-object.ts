import { Repository } from "../repository.js";
import type { Git } from "../shared/git.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { CachedScan, CorruptCache } from "./cached-scan.value-object.js";
import type { ScannerQueries } from "./scanners.port.js";

export type CachedScansState =
  | { readonly state: "current"; readonly repository: Repository }
  | { readonly state: "missing" }
  | {
      readonly state: "stale";
      readonly reason: "uncommitted";
      readonly paths: readonly string[];
    }
  | { readonly state: "stale"; readonly reason: "scan" }
  | { readonly state: "corrupt"; readonly cache: CorruptCache };

export interface WorkingTree {
  readonly head: string | null;
  readonly dirtyPaths: readonly string[] | null;
  hashOf(file: string): string | null;
}

export class CachedScans {
  private constructor(
    private readonly joined: Repository | null,
    private readonly corrupt: CorruptCache | null,
  ) {}

  static of(parts: readonly CachedScan[]): CachedScans {
    const corrupt =
      parts.find((part): part is CorruptCache => part.kind === "corrupt") ??
      null;
    const loaded = parts.flatMap((part) =>
      part.kind === "loaded" ? [part.repository] : [],
    );

    return new CachedScans(
      corrupt === null && loaded.length === parts.length
        ? Repository.join(loaded)
        : null,
      corrupt,
    );
  }

  static read(
    root: RepositoryRoot,
    languages: readonly string[],
    scanners: Pick<ScannerQueries, "readCached">,
  ): CachedScans {
    return CachedScans.of(
      languages.map((language) => scanners.readCached(root, language)),
    );
  }

  repository(): Repository | null {
    if (this.corrupt !== null) {
      throw this.corrupt.refusal();
    }

    return this.joined;
  }

  isReusableAt(head: string, hashOf: (file: string) => string | null): boolean {
    if (this.joined === null) {
      return false;
    }

    return this.joined.extractions.every(
      (extraction) =>
        extraction.commit === head &&
        extraction.modified === false &&
        extraction.files.every((file) => hashOf(file.path) === file.hash),
    );
  }

  stateIn(tree: WorkingTree): CachedScansState {
    if (this.corrupt !== null) {
      return { state: "corrupt", cache: this.corrupt };
    }

    if (this.joined === null) {
      return { state: "missing" };
    }

    if (tree.head === null) {
      return { state: "stale", reason: "scan" };
    }

    if (tree.dirtyPaths !== null && tree.dirtyPaths.length > 0) {
      return {
        state: "stale",
        reason: "uncommitted",
        paths: [...tree.dirtyPaths],
      };
    }

    return tree.dirtyPaths !== null &&
      this.isReusableAt(tree.head, (file) => tree.hashOf(file))
      ? { state: "current", repository: this.joined }
      : { state: "stale", reason: "scan" };
  }

  stateAt(
    root: RepositoryRoot,
    git: Pick<Git, "commit" | "dirtyPaths">,
    scanners: Pick<ScannerQueries, "currentHash">,
  ): CachedScansState {
    if (this.corrupt !== null || this.joined === null) {
      return this.stateIn({ head: null, dirtyPaths: null, hashOf: () => null });
    }

    const head = git.commit(root);

    return this.stateIn({
      head,
      dirtyPaths: head === null ? null : git.dirtyPaths(root),
      hashOf: (file) => scanners.currentHash(root, file),
    });
  }
}
