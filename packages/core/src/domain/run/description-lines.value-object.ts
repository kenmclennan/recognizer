export type DescriptionLines =
  | { kind: "unread" }
  | {
      kind: "read";
      at: number | null;
      described: string[];
      stale: string[];
    };

export class DescriptionLineRules {
  private constructor(private readonly lines: DescriptionLines) {}

  static of(lines: DescriptionLines): DescriptionLineRules {
    return new DescriptionLineRules(lines);
  }

  describedIn(modules: string[]): number {
    const { lines } = this;

    if (lines.kind === "unread") {
      return 0;
    }

    const described = new Set(lines.described);

    return modules.filter((id) => described.has(id)).length;
  }

  staleIn(scope: string[] | null): string[] {
    const { lines } = this;

    if (lines.kind === "unread") {
      return [];
    }

    if (scope === null) {
      return lines.stale;
    }

    const stale = new Set(lines.stale);

    return scope.filter((id) => stale.has(id));
  }

  afterEdits(edited: readonly string[]): DescriptionLines {
    const { lines } = this;

    if (lines.kind === "unread" || edited.length === 0) {
      return lines;
    }

    const changed = new Set(edited);
    const stale = new Set(lines.stale);
    const outdated = lines.described.filter(
      (id) => changed.has(id) && !stale.has(id),
    );

    if (outdated.length === 0) {
      return lines;
    }

    return { ...lines, stale: [...lines.stale, ...outdated] };
  }
}
