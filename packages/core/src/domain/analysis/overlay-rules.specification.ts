import type {
  MetricDeclaration,
  Overlay,
} from "./reported-overlay.value-object.js";

export interface ExpectedOverlay {
  readonly commit: string;
  readonly modified: boolean;
  readonly metrics: readonly MetricDeclaration[];
}

export class InvalidOverlay extends Error {
  constructor(problem: string) {
    super(problem);
    this.name = "InvalidOverlay";
  }
}

export class MetricRule {
  constructor(
    private readonly declaration: {
      readonly type: MetricDeclaration["type"];
      readonly granularity: string;
    },
  ) {}

  valueProblem(value: unknown): string | null {
    const type = this.declaration.type;

    if (type === "boolean") {
      return typeof value === "boolean" ? null : "is not a boolean";
    }

    if (typeof value !== "number" || !Number.isFinite(value)) {
      return "is not a finite number";
    }

    if (type === "ratio" && (value < 0 || value > 1)) {
      return "is outside 0 to 1";
    }

    if (type === "count" && (!Number.isInteger(value) || value < 0)) {
      return "is not a non-negative integer";
    }

    return null;
  }

  idProblem(id: string): string | null {
    return this.declaration.granularity === "folder" && id.includes("::")
      ? `${id} is not a folder id`
      : null;
  }
}

export class OverlayRules {
  constructor(private readonly expected: ExpectedOverlay) {}

  admit(candidate: Overlay): Overlay {
    const problem = this.problem(candidate);

    if (problem !== null) {
      throw new InvalidOverlay(problem);
    }

    return candidate;
  }

  problem(overlay: Overlay): string | null {
    const expected = this.expected;

    if (overlay.commit !== expected.commit) {
      return `overlay commit ${overlay.commit} is not the repository's ${expected.commit}`;
    }

    if (overlay.modified !== expected.modified) {
      return `overlay modified ${overlay.modified} is not the repository's ${expected.modified}`;
    }

    const declared = overlay.metrics;
    const matches =
      declared.length === expected.metrics.length &&
      expected.metrics.every((metric) =>
        declared.some((candidate) => this.sameDeclaration(candidate, metric)),
      );

    if (!matches) {
      return "overlay metrics differ from the registered declarations";
    }

    for (const [name, byId] of Object.entries(overlay.values)) {
      const metric = declared.find((candidate) => candidate.name === name);

      if (metric === undefined) {
        return `overlay values has undeclared metric ${name}`;
      }

      const rule = new MetricRule(metric);

      for (const [id, entry] of Object.entries(byId)) {
        const idProblem = rule.idProblem(id);

        if (idProblem !== null) {
          return `overlay values ${name} ${idProblem}`;
        }

        const problem = rule.valueProblem(entry);

        if (problem !== null) {
          return `overlay values ${name} ${id} ${problem}`;
        }
      }
    }

    return null;
  }

  private sameDeclaration(a: MetricDeclaration, b: MetricDeclaration): boolean {
    return (
      a.name === b.name &&
      a.type === b.type &&
      a.granularity === b.granularity &&
      a.bad === b.bad
    );
  }
}
