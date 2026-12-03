import {
  type Identity,
  type PolicyRule,
  ViolationRanking,
} from "@recognizer/core";
import { readScanFile } from "./adapters/filesystem/scan-translator.js";

export function check(
  scan: unknown,
  policy: readonly PolicyRule[],
  baseline: Identity[] | null,
): ViolationRanking {
  return ViolationRanking.against(
    readScanFile(scan).violations(policy),
    baseline,
  );
}
