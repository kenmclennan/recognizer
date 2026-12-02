export class UnansweredOwner {
  private constructor(
    private readonly program: string,
    private readonly reason: string,
  ) {}

  static of(program: string, reason: string): UnansweredOwner {
    return new UnansweredOwner(program, reason);
  }

  line(): string {
    return `${this.program} did not answer: ${this.reason}`;
  }
}
