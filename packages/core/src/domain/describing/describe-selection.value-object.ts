import type { Repository } from "../repository.js";
import { DescribeSubject } from "./describe-subject.value-object.js";

type SelectionKind = "stale" | "all" | "names";

export class DescribeSelection {
  private constructor(
    private readonly kind: SelectionKind,
    private readonly ids: readonly string[] | undefined,
  ) {}

  static stale(within?: readonly string[]): DescribeSelection {
    return new DescribeSelection("stale", within);
  }

  static all(within?: readonly string[]): DescribeSelection {
    return new DescribeSelection("all", within);
  }

  static named(names: readonly string[]): DescribeSelection {
    return new DescribeSelection("names", names);
  }

  requireKnown(repository: Repository): void {
    if (this.kind === "names") {
      DescribeSubject.requireKnown(repository, this.ids ?? []);
    }
  }

  skipped(modules: readonly string[]): string[] {
    if (this.kind === "names" || this.ids === undefined) {
      return [];
    }

    return this.ids.filter((id) => !modules.includes(id));
  }

  inScope(id: string): boolean {
    return (
      this.kind === "names" || this.ids === undefined || this.ids.includes(id)
    );
  }

  picks(subject: DescribeSubject): boolean {
    if (this.kind === "all") {
      return true;
    }

    if (this.kind === "names") {
      return (this.ids ?? []).includes(subject.id);
    }

    return subject.needsDescribing();
  }
}
