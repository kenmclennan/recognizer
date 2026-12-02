import { Repository } from "../repository.js";

export type CachedScansState =
  | { readonly state: "current"; readonly repository: Repository }
  | { readonly state: "missing" }
  | {
      readonly state: "stale";
      readonly reason: "uncommitted";
      readonly paths: string[];
    }
  | { readonly state: "stale"; readonly reason: "scan" };

export interface WorkingTree {
  readonly head: string | null;
  readonly dirtyPaths: readonly string[] | null;
  hashOf(file: string): string | null;
}

export class CachedScans {
  private constructor(private readonly joined: Repository | null) {}

  static of(parts: readonly (Repository | null)[]): CachedScans {
    const present = parts.filter((part): part is Repository => part !== null);

    return new CachedScans(
      present.length === parts.length ? Repository.join(present) : null,
    );
  }

  repository(): Repository | null {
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
}
