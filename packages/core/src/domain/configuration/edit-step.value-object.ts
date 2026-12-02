export type Step =
  | { kind: "key"; name: string }
  | { kind: "entry"; identity: string; name: string };

const WARNING_SECTION = "sensors.structure.warnings.";

export class EditSteps {
  private constructor(private readonly steps: readonly Step[]) {}

  static from(steps: readonly Step[]): EditSteps {
    return new EditSteps(steps);
  }

  list(): Step[] {
    return [...this.steps];
  }

  count(): number {
    return this.steps.length;
  }

  inWarnings(at: number): boolean {
    return this.steps
      .slice(0, at)
      .map((entry) => entry.name)
      .join(".")
      .startsWith(WARNING_SECTION);
  }

  dropsEmptyHolder(): boolean {
    return (
      this.inWarnings(this.steps.length - 1) ||
      this.steps[0]?.name === "describer"
    );
  }
}
