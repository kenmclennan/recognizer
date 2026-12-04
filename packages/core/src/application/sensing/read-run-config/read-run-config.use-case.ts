import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import type { ConfigDocument } from "../../../domain/configuration/config-document.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadRunConfig } from "./read-run-config.port.js";

export class ReadRunConfigUseCase implements ReadRunConfig {
  constructor(private readonly config: Pick<ConfigRepository, "run">) {}

  read(root: RepositoryRoot, skipRetired: boolean): ConfigDocument | null {
    return this.config.run(root, skipRetired);
  }
}
