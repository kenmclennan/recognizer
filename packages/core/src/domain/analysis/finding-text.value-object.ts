import { type Principle, principleName } from "../principles.js";
import type { Finding } from "./finding.entity.js";
import type { ViolatedRule } from "./policy-rule.value-object.js";
import type { ViolationDependency } from "./violation.entity.js";

export type FindingNote = {
  readonly severity: "violation" | "warning";
  readonly text: string;
  readonly why: string;
};

export class ViolatedRuleText {
  constructor(private readonly rule: ViolatedRule) {}

  text(): string {
    const rule = this.rule;

    if (rule.type === "level") {
      return `level ${rule.fromLevel} -> ${rule.toLevel}`;
    }

    if (rule.type === "uses") {
      return `uses ${rule.fromComponent} -> ${rule.toComponent}`;
    }

    return `forbid ${rule.pattern}`;
  }
}

export class ImportText {
  constructor(private readonly dependency: ViolationDependency) {}

  text(): string {
    const verb =
      this.dependency.kind === "depends" ? "depends on" : this.dependency.kind;

    return `${verb} ${this.dependency.to} at line ${this.dependency.lines.join(", ")}`;
  }
}

export class FindingNotes {
  constructor(
    private readonly documents: readonly {
      readonly findings: readonly Finding[];
    }[],
    private readonly published: readonly Principle[],
  ) {}

  byModule(): Map<string, FindingNote[]> {
    const violations = new Map<string, FindingNote[]>();
    const warnings = new Map<string, FindingNote[]>();

    for (const document of this.documents) {
      for (const record of document.findings) {
        const isViolation = record.severity === "violation";
        const target = isViolation ? violations : warnings;
        const note = {
          severity: record.severity,
          text: record.summary,
          why: this.whyOf(record),
        };

        for (const id of record.files) {
          target.set(id, [...(target.get(id) ?? []), note]);
        }
      }
    }

    const merged = new Map<string, FindingNote[]>();

    for (const id of new Set([...violations.keys(), ...warnings.keys()])) {
      merged.set(id, [
        ...(violations.get(id) ?? []),
        ...(warnings.get(id) ?? []),
      ]);
    }

    return merged;
  }

  private whyOf(record: Finding): string {
    const rule = record.dependencies?.[0]?.rules?.[0];

    return record.severity === "violation" && rule !== undefined
      ? new ViolatedRuleText(rule).text()
      : principleName(record.principle, this.published);
  }
}

export class DuplicatedLines {
  constructor(private readonly record: Finding) {}

  count(): number {
    return (this.record.members ?? []).reduce(
      (sum, member) =>
        member.lines === undefined
          ? sum
          : sum + (member.lines[1] - member.lines[0] + 1),
      0,
    );
  }
}

export class DuplicationRanking {
  constructor(private readonly records: readonly Finding[]) {}

  ranked(): Finding[] {
    const ranked = this.records
      .filter((record) => record.kind === "duplication")
      .sort(
        (a, b) =>
          new DuplicatedLines(b).count() - new DuplicatedLines(a).count() ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    let next = 0;

    return this.records.map((record) =>
      record.kind === "duplication" ? (ranked[next++] as Finding) : record,
    );
  }
}
