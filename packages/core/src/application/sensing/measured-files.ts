import {
  type DocumentFreshness,
  measuredWithin,
} from "../../domain/freshness.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Repository } from "../../domain/repository.js";
import { measuredModules } from "../analysis/sense-structure.js";

export function measuredFiles(
  repository: Repository,
  policy: readonly PolicyRule[] | null,
  narrowedByPolicy: boolean,
  freshness: DocumentFreshness,
): string[] {
  return measuredWithin(
    freshness,
    narrowedByPolicy ? measuredModules(repository, policy) : null,
  );
}
