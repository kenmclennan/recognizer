import type { Warning } from "../warning.entity.js";
import { CodePointText } from "./code-point-text.value-object.js";

export class RankedFindings {
  constructor(readonly findings: readonly Warning[]) {}

  ordered(): Warning[] {
    return [...this.findings].sort(
      (a, b) =>
        this.linesOf(b) - this.linesOf(a) ||
        new CodePointText(a.id).compareTo(b.id),
    );
  }

  private linesOf(finding: Warning): number {
    return (finding.members ?? []).reduce(
      (sum, member) =>
        sum +
        ((member.lines as [number, number])[1] -
          (member.lines as [number, number])[0] +
          1),
      0,
    );
  }
}
