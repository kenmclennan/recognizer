import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadViewAuthor {
  execute(root: RepositoryRoot): string;
}
