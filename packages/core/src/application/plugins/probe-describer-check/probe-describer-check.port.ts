import type { DescriberCheckResult } from "../../../domain/describing/describer-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ProbeDescriberCheck {
  probe(root: RepositoryRoot, command: readonly string[]): DescriberCheckResult;
}
