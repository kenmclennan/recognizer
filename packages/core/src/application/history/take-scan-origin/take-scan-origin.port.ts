import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface TakeScanOrigin {
  execute(key: string, root: RepositoryRoot): null;
}
