import type { ConfigDocument } from "../../../domain/configuration/config-document.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadRunConfig {
  read(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null;
}
