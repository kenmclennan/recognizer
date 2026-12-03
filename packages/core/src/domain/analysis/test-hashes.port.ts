import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type TestHashesRead =
  | { readonly kind: "read"; readonly hashes: ReadonlyMap<string, string> }
  | { readonly kind: "unreadable"; readonly reason: string };

export interface TestHashes {
  published(): boolean;
  read(
    root: RepositoryRoot,
    known: ReadonlyMap<string, string>,
  ): TestHashesRead;
}
