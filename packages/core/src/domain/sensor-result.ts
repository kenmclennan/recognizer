import type { Finding } from "./finding.js";
import {
  type DocumentFreshness,
  documentFreshness,
  type Freshness,
} from "./freshness.js";
import type { Repository } from "./repository.js";
import type { SensorFindings } from "./sensor-findings.js";

export interface FindingAcceptance {
  narrow(finding: Finding): Finding | null;
}

type Judge = Pick<Freshness, "valid" | "current">;

function namedModules(record: Finding): string[] {
  return [
    ...record.files,
    ...(record.members ?? []).map((member) => member.file),
  ];
}

export class SensorResult {
  readonly document: SensorFindings;

  private constructor(document: SensorFindings) {
    this.document = document;
  }

  static of(document: SensorFindings): SensorResult {
    return new SensorResult(document);
  }

  freshness(repository: Repository, tests: string | null): DocumentFreshness {
    return documentFreshness(repository, this.document, tests);
  }

  split(judge: Judge): { shown: Finding[]; hidden: Finding[] } {
    const shown: Finding[] = [];
    const hidden: Finding[] = [];

    for (const record of this.document.findings) {
      const named = namedModules(record);
      const counts =
        named.length === 0
          ? judge.valid(this.document)
          : named.every((module) => judge.current(this.document, module));

      (counts ? shown : hidden).push(record);
    }

    return { shown, hidden };
  }

  visible(judge: Judge, acceptance: FindingAcceptance): Finding[] {
    return this.split(judge).shown.flatMap((record) => {
      if (record.severity !== "violation") {
        return [record];
      }

      const narrowed = acceptance.narrow(record);

      return narrowed === null ? [] : [narrowed];
    });
  }
}
