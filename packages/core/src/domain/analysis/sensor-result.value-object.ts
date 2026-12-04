import type { Repository } from "../repository.js";
import type { SensorFindings } from "../sensing/recorded-run.value-object.js";
import {
  type DocumentFreshness,
  Staleness,
} from "../sensing/staleness.value-object.js";
import type { Finding } from "./finding.entity.js";
import type { TestsDigest } from "./tests-digest.value-object.js";

export interface FindingAcceptance {
  narrow(finding: Finding): Finding | null;
}

type Judge = Pick<Staleness, "valid" | "current">;

export class SensorResult {
  readonly document: SensorFindings;

  private constructor(document: SensorFindings) {
    this.document = document;
  }

  static of(document: SensorFindings): SensorResult {
    return new SensorResult(document);
  }

  freshness(repository: Repository, tests: TestsDigest): DocumentFreshness {
    return new Staleness(repository, tests).of(this.document);
  }

  split(judge: Judge): { shown: Finding[]; hidden: Finding[] } {
    const shown: Finding[] = [];
    const hidden: Finding[] = [];

    for (const record of this.document.findings) {
      const named = this.namedModules(record);
      const counts =
        named.length === 0
          ? judge.valid(this.document)
          : named.every((module) => judge.current(this.document, module));

      (counts ? shown : hidden).push(record);
    }

    return { shown, hidden };
  }

  private namedModules(record: Finding): string[] {
    return [
      ...record.files,
      ...(record.members ?? []).map((member) => member.file),
    ];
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
