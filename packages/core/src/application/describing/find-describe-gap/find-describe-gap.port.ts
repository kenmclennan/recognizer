import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface FindDescribeGap {
  find(root: RepositoryRoot, modules: string[]): string[] | null;
}
