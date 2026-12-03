import type { ConfigRepository } from "../../../domain/configuration/config.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export function requireValidConfig(
  config: Pick<ConfigRepository, "invalidReasons">,
  root: string,
): void {
  const reasons = config.invalidReasons(RepositoryRoot.of(root));

  if (reasons !== null) {
    throw new InvalidRequest([`config.yaml: ${reasons.join("; ")}`]);
  }
}
