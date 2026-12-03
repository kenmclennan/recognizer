import type {
  DescriberCheck,
  DescriberCheckRun,
} from "../../../domain/plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { DescriberCheckService } from "../services/describer-check.service.js";
import type { ProbeDescriberCheck } from "./probe-describer-check.port.js";

export class ProbeDescriberCheckUseCase implements ProbeDescriberCheck {
  constructor(private readonly run: DescriberCheckRun) {}

  probe(root: RepositoryRoot, command: readonly string[]): DescriberCheck {
    return new DescriberCheckService(this.run).probe(root, command);
  }
}
