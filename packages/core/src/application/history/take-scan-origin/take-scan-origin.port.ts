import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface TakeScanOrigin {
  execute(root: RepositoryRoot): null;
}
