import { InvalidRequest } from "../invalid-request.js";
import { Neighbours } from "../neighbours.js";
import type { Repository } from "../repository.js";
import type { SourceText } from "./describer.port.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { Responsibilities } from "./responsibilities.entity.js";
import type { LineStatus } from "./responsibility.value-object.js";

export type SubjectStatus = LineStatus | { readonly status: "unreadable" };

export class DescribeSubject {
  private constructor(
    readonly id: string,
    readonly hash: string | null,
    readonly files: readonly string[],
    readonly source: string,
    readonly status: SubjectStatus,
  ) {}

  static of(
    read: (module: string) => SourceText | null,
    repository: Repository,
    id: string,
    responsibilities: Responsibilities,
    describer: DescriberRef,
  ): DescribeSubject {
    const files = DescribeSubject.sourceFiles(repository, id);
    const found = files.length === 0 ? null : read(id);

    if (found === null) {
      return new DescribeSubject(id, null, [], "", { status: "unreadable" });
    }

    return new DescribeSubject(
      id,
      found.hash,
      files,
      found.text,
      describer.statusOf(responsibilities.get(id), found.hash),
    );
  }

  static requireKnown(repository: Repository, names: readonly string[]): void {
    const known = Neighbours.moduleNames(repository);
    const unknown = names.filter((name) => !known.includes(name));

    if (unknown.length > 0) {
      throw new InvalidRequest(unknown.map((name) => `no such file: ${name}`));
    }
  }

  needsDescribing(): boolean {
    return (
      this.status.status === "missing" ||
      this.status.status === "out-of-date" ||
      this.status.status === "unreadable"
    );
  }

  private static sourceFiles(repository: Repository, id: string): string[] {
    if (!repository.hasFile(id)) {
      return [];
    }

    return repository.extractions.some(({ files }) =>
      files.some((file) => file.path === id),
    )
      ? [id]
      : [];
  }
}
