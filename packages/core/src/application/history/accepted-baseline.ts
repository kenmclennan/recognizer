import {
  baselineAcceptance,
  identityKey,
} from "../../domain/history/baseline.js";
import type { BaselineRepository } from "../../domain/history/baseline-repository.js";
import type { FindingAcceptance } from "../../domain/sensor-result.js";

export type AcceptedBaselinePorts = Pick<BaselineRepository, "exists" | "read">;

export function acceptedBaseline(
  baselines: AcceptedBaselinePorts,
  path: string,
): FindingAcceptance {
  if (!baselines.exists(path)) {
    return baselineAcceptance(new Set());
  }

  try {
    return baselineAcceptance(new Set(baselines.read(path).map(identityKey)));
  } catch {
    return baselineAcceptance(new Set());
  }
}
