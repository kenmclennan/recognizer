export class SetupStep {
  private constructor(
    private readonly step: string,
    private readonly state: string,
  ) {}

  static of(step: string, state: string): SetupStep {
    return new SetupStep(step, state);
  }

  line(): string {
    return JSON.stringify({
      event: "step",
      step: this.step,
      state: this.state,
    });
  }
}
