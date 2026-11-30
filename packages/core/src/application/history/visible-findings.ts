import type { Finding } from "../../domain/finding.js";
import { narrowViolationRecord } from "../../domain/history/baseline.js";

export function visibleFindings(
  shown: readonly Finding[],
  accepted: ReadonlySet<string>,
): Finding[] {
  return shown.flatMap((record) => {
    if (record.severity !== "violation") {
      return [record];
    }

    const narrowed = narrowViolationRecord(record, accepted);

    return narrowed === null ? [] : [narrowed];
  });
}
