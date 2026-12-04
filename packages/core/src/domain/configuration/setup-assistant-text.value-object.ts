export class SetupAssistantText {
  private readonly program = "the assistant";

  private readonly signedOutMarkers: readonly string[] = ["not logged in"];

  private readonly limitMarkers: readonly string[] = [
    "usage limit",
    "rate limit",
  ];

  readonly signedOutReason =
    "The assistant is not signed in. Sign it in from a terminal, then try again.";

  couldNotStart(): string {
    return `${this.program} could not start`;
  }

  noProposal(): string {
    return `${this.program} answered without a proposal`;
  }

  answerFailure(text: string): string {
    const lower = text.toLowerCase();

    return this.signedOutMarkers.some((marker) => lower.includes(marker))
      ? this.signedOutReason
      : text;
  }

  exitFailure(exit: number | null, detail: string, tail: string): string {
    const lower = detail.toLowerCase();

    return this.limitMarkers.some((marker) => lower.includes(marker))
      ? `${this.program} hit a usage or rate limit: ${tail}`
      : `${this.program} exited ${exit === null ? "by signal" : exit} without an answer: ${tail}`;
  }
}
