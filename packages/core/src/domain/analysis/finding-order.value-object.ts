import type { Finding } from "./finding.entity.js";
import { DuplicatedLines } from "./finding-text.value-object.js";

export type FindingsLevel = "none" | "warning" | "violation";

export type FindingsStanding = {
  readonly violations: number;
  readonly level: FindingsLevel;
};

export class FindingOrder<T> {
  private static readonly SEVERITIES: readonly Finding["severity"][] = [
    "violation",
    "warning",
  ];

  constructor(
    private readonly items: readonly T[],
    private readonly recordOf: (item: T) => Finding,
  ) {}

  static of(findings: readonly Finding[]): FindingOrder<Finding> {
    return new FindingOrder(findings, (finding) => finding);
  }

  sorted(): T[] {
    return [...this.items].sort((a, b) =>
      this.compare(this.recordOf(a), this.recordOf(b)),
    );
  }

  private compare(a: Finding, b: Finding): number {
    return (
      FindingOrder.SEVERITIES.indexOf(a.severity) -
        FindingOrder.SEVERITIES.indexOf(b.severity) ||
      this.byCodeUnit(a.kind, b.kind) ||
      this.withinKind(a, b)
    );
  }

  private withinKind(a: Finding, b: Finding): number {
    if (a.kind === "duplication") {
      return (
        new DuplicatedLines(b).count() - new DuplicatedLines(a).count() ||
        this.byCodeUnit(a.id, b.id)
      );
    }

    return (
      this.byCodeUnit(a.files[0] ?? "", b.files[0] ?? "") ||
      this.byCodeUnit(a.id, b.id)
    );
  }

  private byCodeUnit(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

export class FindingsTally {
  constructor(
    private readonly findings: readonly Pick<Finding, "severity">[],
  ) {}

  standing(): FindingsStanding {
    const violations = this.findings.filter(
      (finding) => finding.severity === "violation",
    ).length;

    if (violations > 0) {
      return { violations, level: "violation" };
    }

    return {
      violations: 0,
      level: this.findings.length === 0 ? "none" : "warning",
    };
  }

  severity(): Finding["severity"] {
    return this.standing().level === "violation" ? "violation" : "warning";
  }

  header(): string | null {
    if (this.findings.length === 0) {
      return null;
    }

    const { violations } = this.standing();
    const warnings = this.findings.length - violations;
    const parts: string[] = [];

    if (violations > 0) {
      parts.push(
        `${violations} ${violations === 1 ? "violation" : "violations"}`,
      );
    }

    if (warnings > 0) {
      parts.push(`${warnings} ${warnings === 1 ? "warning" : "warnings"}`);
    }

    return parts.join(", ");
  }
}
