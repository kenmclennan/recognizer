export class SetupReadFailure {
  private constructor(
    readonly messages: readonly string[],
    readonly cause: unknown,
  ) {}

  static thrown(error: unknown): SetupReadFailure {
    const messages = (error as { messages?: unknown } | null)?.messages;

    if (
      Array.isArray(messages) &&
      messages.every((one) => typeof one === "string")
    ) {
      return new SetupReadFailure([...messages], error);
    }

    return new SetupReadFailure(
      [error instanceof Error ? error.message : String(error)],
      error,
    );
  }

  static reported(reason: string): SetupReadFailure {
    return new SetupReadFailure([reason], null);
  }

  reason(): string {
    return this.messages.join("; ");
  }
}
