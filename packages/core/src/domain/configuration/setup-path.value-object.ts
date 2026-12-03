export class SetupPath {
  private constructor(readonly value: string) {}

  static of(text: string): SetupPath {
    return new SetupPath(text);
  }

  toString(): string {
    return this.value;
  }
}
