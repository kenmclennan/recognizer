import type { MetricDeclaration, Overlay } from "./reported-overlay.js";

export interface ExpectedOverlay {
  commit: string;
  modified: boolean;
  metrics: readonly MetricDeclaration[];
}

export class InvalidOverlay extends Error {
  constructor(problem: string) {
    super(problem);
    this.name = "InvalidOverlay";
  }
}

export class OverlayRules {
  static admit(candidate: Overlay, expected: ExpectedOverlay): Overlay {
    const problem = OverlayRules.problem(candidate, expected);

    if (problem !== null) {
      throw new InvalidOverlay(problem);
    }

    return candidate;
  }

  static valueProblem(
    type: MetricDeclaration["type"],
    value: unknown,
  ): string | null {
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

  static idProblem(granularity: string, id: string): string | null {
    return granularity === "folder" && id.includes("::")
      ? `${id} is not a folder id`
      : null;
  }

  static sameDeclaration(a: MetricDeclaration, b: MetricDeclaration): boolean {
    return (
      a.name === b.name &&
      a.type === b.type &&
      a.granularity === b.granularity &&
      a.bad === b.bad
    );
  }

  static problem(overlay: Overlay, expected: ExpectedOverlay): string | null {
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
        declared.some((candidate) =>
          OverlayRules.sameDeclaration(candidate, metric),
        ),
      );

    if (!matches) {
      return "overlay metrics differ from the registered declarations";
    }

    for (const [name, byId] of Object.entries(overlay.values)) {
      const metric = declared.find((candidate) => candidate.name === name);

      if (metric === undefined) {
        return `overlay values has undeclared metric ${name}`;
      }

      for (const [id, entry] of Object.entries(byId)) {
        const idProblem = OverlayRules.idProblem(metric.granularity, id);

        if (idProblem !== null) {
          return `overlay values ${name} ${idProblem}`;
        }

        const problem = OverlayRules.valueProblem(metric.type, entry);

        if (problem !== null) {
          return `overlay values ${name} ${id} ${problem}`;
        }
      }
    }

    return null;
  }
}
