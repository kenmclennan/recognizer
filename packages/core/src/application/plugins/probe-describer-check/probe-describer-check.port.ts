import type { DescriberCheck } from "../../../domain/plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ProbeDescriberCheck {
  probe(root: RepositoryRoot, command: readonly string[]): DescriberCheck;
}
