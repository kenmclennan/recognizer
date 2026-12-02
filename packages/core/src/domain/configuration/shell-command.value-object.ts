const SAFE_ARGUMENT = /^[A-Za-z0-9_@%+=:,./-]+$/;

export class ShellCommand {
  private constructor(private readonly argv: readonly string[]) {}

  static of(argv: readonly string[]): ShellCommand {
    return new ShellCommand(argv);
  }

  quoted(): string {
    return this.argv
      .map((argument) =>
        SAFE_ARGUMENT.test(argument)
          ? argument
          : `'${argument.replaceAll("'", "'\\''")}'`,
      )
      .join(" ");
  }
}
