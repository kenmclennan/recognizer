import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface CurrentTests {
  digest(root: RepositoryRoot): string | null;
}
