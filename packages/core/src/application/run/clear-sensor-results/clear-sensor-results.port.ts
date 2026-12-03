import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ClearSensorResults {
  clear(root: RepositoryRoot, plugin: string): void;
}
