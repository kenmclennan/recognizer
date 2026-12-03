import {
  type Identity,
  PolicyCheck,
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
    new PolicyCheck(readScanFile(scan), policy).violations(),
    baseline,
  );
}
