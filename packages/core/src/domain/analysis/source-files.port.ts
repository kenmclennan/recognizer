import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface SourceFiles {
  readBytes(root: RepositoryRoot, relativePath: string): Uint8Array;
  hashOf(root: RepositoryRoot, relativePath: string): string | null;
  readText(root: RepositoryRoot, relativePath: string): string | null;
}
