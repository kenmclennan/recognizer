import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface LocateDescriber {
  locate(root: RepositoryRoot): LocatedDescriber;
}
