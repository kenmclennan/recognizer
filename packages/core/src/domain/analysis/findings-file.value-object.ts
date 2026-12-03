export class FindingsFile {
  private constructor(readonly value: string) {}

  static of(text: string): FindingsFile {
    return new FindingsFile(text);
  }

  toString(): string {
    return this.value;
  }
}
