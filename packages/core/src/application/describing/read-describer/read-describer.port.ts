import type { DescriberRef } from "../../../domain/describing/describer-ref.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadDescriber {
  read(root: RepositoryRoot): DescriberRef;
}
