import { identityKey } from "../../domain/history/baseline.js";
import type { BaselineRepository } from "../../domain/history/baseline-repository.js";

export type AcceptedBaselinePorts = Pick<BaselineRepository, "exists" | "read">;

export function acceptedBaseline(
  baselines: AcceptedBaselinePorts,
  path: string,
): Set<string> {
  if (!baselines.exists(path)) {
    return new Set();
  }

  try {
    return new Set(baselines.read(path).map(identityKey));
  } catch {
    return new Set();
  }
}
