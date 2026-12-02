export class UnreadableFindings {
  private constructor(
    private readonly stored: ReadonlyArray<{ name: string; status: string }>,
  ) {}

  static of(
    stored: ReadonlyArray<{ name: string; status: string }>,
  ): UnreadableFindings {
    return new UnreadableFindings(stored);
  }

  names(): Set<string> {
    return new Set(
      this.stored
        .filter((one) => one.status === "invalid")
        .map((one) => one.name),
    );
  }
}
