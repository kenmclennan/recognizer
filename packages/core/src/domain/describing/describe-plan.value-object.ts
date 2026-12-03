import { Neighbours } from "../neighbours.js";
import type { Repository } from "../repository.js";
import { DescribeRequest } from "./describe-request.value-object.js";
import type { DescribeSelection } from "./describe-selection.value-object.js";
import { DescribeSubject } from "./describe-subject.value-object.js";
import type { SourceText } from "./describer.port.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { Responsibilities } from "./responsibilities.entity.js";

export class DescribePlan {
  private constructor(
    private readonly repository: Repository,
    private readonly modules: readonly string[],
    private readonly selection: DescribeSelection,
  ) {}

  static of(
    repository: Repository,
    selection: DescribeSelection,
  ): DescribePlan {
    selection.requireKnown(repository);

    return new DescribePlan(
      repository,
      Neighbours.moduleNames(repository),
      selection,
    );
  }

  skipped(): string[] {
    return this.selection.skipped(this.modules);
  }

  subjects(
    read: (module: string) => SourceText | null,
    lines: Responsibilities,
    describer: DescriberRef,
  ): DescribeSubject[] {
    return this.modules
      .slice()
      .sort()
      .filter((id) => this.selection.inScope(id))
      .map((id) =>
        DescribeSubject.of(read, this.repository, id, lines, describer),
      );
  }

  candidates(subjects: readonly DescribeSubject[]): DescribeSubject[] {
    return subjects.filter((subject) => this.selection.picks(subject));
  }

  priced(candidates: readonly DescribeSubject[]): DescribeSubject[] {
    return candidates.filter((subject) => subject.hash !== null);
  }

  requestOf(subject: DescribeSubject): DescribeRequest {
    return DescribeRequest.of(
      this.repository,
      [...this.modules],
      subject.id,
      subject.files,
      subject.source,
    );
  }

  pruned(lines: Responsibilities): string[] {
    return lines.ids().filter((id) => !this.modules.includes(id));
  }
}
