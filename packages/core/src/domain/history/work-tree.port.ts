import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface FileStamp {
  readonly modified: number | null;
  readonly length: number;
}

export interface WorkTree {
  isFile(root: RepositoryRoot, relative: string): Promise<boolean>;
  stamp(root: RepositoryRoot, relative: string): Promise<FileStamp | null>;
  hash(root: RepositoryRoot, relative: string): Promise<string | null>;
  exists(root: RepositoryRoot, relative: string): Promise<boolean>;
  walk(
    root: RepositoryRoot,
    relative: string,
    descend: (directory: string) => Promise<boolean>,
  ): Promise<readonly string[]>;
}
