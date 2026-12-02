export class SetupCommandGrammar {
  constructor(
    private readonly maxArguments = 20,
    private readonly maxArgumentLength = 4096,
  ) {}

  isSatisfiedBy(argv: string[]): boolean {
    return this.refusalOf(argv) === null;
  }

  refusalOf(argv: string[]): string | null {
    if (argv.length > this.maxArguments) {
      return `more than ${this.maxArguments} arguments`;
    }

    for (const argument of argv) {
      if (argument === "--repository") {
        return "carries --repository";
      }

      if (argument.includes("\0")) {
        return "an argument contains a NUL";
      }

      if (argument.length > this.maxArgumentLength) {
        return `an argument is longer than ${this.maxArgumentLength} characters`;
      }
    }

    if (argv[0] !== "recognizer") {
      return "not a recognizer command";
    }

    const verb = argv[1];

    if (verb === "config" || verb === "policy") {
      return null;
    }

    if (verb === "scan") {
      return argv.length === 2 ? null : "scan takes no argument";
    }

    if (verb === "sensors" && argv[2] === "check") {
      const rest = argv.slice(3);
      const names = rest.filter((argument) => argument !== "--run");
      const first = names[0];

      if (
        names.length > 1 ||
        rest.filter((argument) => argument === "--run").length > 1 ||
        first?.startsWith("-") === true
      ) {
        return "sensors check takes --run and at most one sensor name";
      }

      return null;
    }

    return "not a command setup may run";
  }
}
