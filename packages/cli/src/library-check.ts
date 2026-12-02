import {
  checkViolations,
  type Identity,
  type PolicyRule,
  type ViolationRanking,
} from "@recognizer/core";
import { readScanFile } from "./adapters/filesystem/scan-translator.js";

export function check(
  scan: unknown,
  policy: readonly PolicyRule[],
  baseline: Identity[] | null,
): ViolationRanking {
  return checkViolations(readScanFile(scan), policy, baseline);
}
