import type { ConfigDocument } from "../../domain/configuration/config-document.entity.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import type { SensingPorts } from "./internal/sensing-ports.js";

export function readRunConfig(
  ports: SensingPorts,
  root: string,
  skipRetired: boolean,
): ConfigDocument | null {
  return ports.config.run(RepositoryRoot.of(root), skipRetired);
}
