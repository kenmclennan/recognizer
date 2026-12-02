import type { ConfigRepository } from "../../../domain/config-repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";

export function requireValidConfig(
  config: Pick<ConfigRepository, "invalidReasons">,
  root: string,
): void {
  const reasons = config.invalidReasons(root);

  if (reasons !== null) {
    throw new InvalidRequest([`config.yaml: ${reasons.join("; ")}`]);
  }
}
