import type { Finding } from "../analysis/finding.entity.js";
import type { Violation } from "../analysis/violation.entity.js";
import type { BaselineEntry } from "./baseline-entry.value-object.js";

export interface GrownViolation {
  readonly violation: Violation;
  readonly grown: boolean;
}

export type ReportedViolation =
  | { readonly type: "violation"; readonly value: GrownViolation }
  | { readonly type: "other"; readonly value: Finding };

export class Candidate {
  readonly entries: BaselineEntry[];
  readonly keys: string[];
  readonly value: ReportedViolation;

  constructor(fields: {
    readonly entries: BaselineEntry[];
    readonly keys: string[];
    readonly value: ReportedViolation;
  }) {
    this.entries = fields.entries;
    this.keys = fields.keys;
    this.value = fields.value;
  }

  static baselineOf(candidates: readonly Candidate[]): BaselineEntry[] {
    const written = new Map<string, BaselineEntry>();

    for (const one of candidates) {
      for (const [index, entry] of one.entries.entries()) {
        written.set(one.keys[index] as string, entry);
      }
    }

    return [...written.values()];
  }

  reportedAmong(fresh: ReadonlySet<string>, grown: boolean): ReportedViolation {
    if (this.value.type === "other") {
      return this.value;
    }

    const { violation } = this.value.value;

    return {
      type: "violation",
      value: {
        violation: violation.narrowedTo((_, index) =>
          fresh.has(this.keys[index] as string),
        ),
        grown,
      },
    };
  }

  static modulesOf(value: ReportedViolation): string[] {
    if (value.type === "violation") {
      const { violation } = value.value;

      return [violation.file, ...violation.dependencies.map((one) => one.to)];
    }

    return [
      ...value.value.files,
      ...(value.value.dependencies ?? []).flatMap((edge) => [
        edge.from,
        edge.to,
      ]),
    ];
  }
}
