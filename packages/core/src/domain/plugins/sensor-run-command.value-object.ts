export class SensorRunCommand {
  private constructor(
    private readonly program: readonly string[],
    private readonly settings: Record<string, unknown>,
  ) {}

  static of(
    program: readonly string[],
    settings: Record<string, unknown>,
  ): SensorRunCommand {
    return new SensorRunCommand(program, settings);
  }

  words(): string[] {
    return [
      ...this.program,
      "run",
      "--repository",
      "{repository}",
      "--commit",
      "{commit}",
      "--output",
      "{output}",
      "--settings",
      JSON.stringify(this.settings),
    ];
  }
}
