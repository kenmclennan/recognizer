export class SetupRunId {
  private constructor(readonly value: string) {}

  static of(text: string): SetupRunId {
    return new SetupRunId(text);
  }

  equals(other: SetupRunId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
