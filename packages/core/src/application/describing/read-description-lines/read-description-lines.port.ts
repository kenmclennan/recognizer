import type { DescriptionLines } from "../../../domain/run/description-lines.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadDescriptionLines {
  read(root: RepositoryRoot): DescriptionLines;
}
