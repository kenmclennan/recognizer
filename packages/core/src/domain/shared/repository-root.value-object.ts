export class RepositoryRoot {
  static readonly FOLDER = ".recognizer";

  private constructor(readonly value: string) {}

  static of(text: string): RepositoryRoot {
    return new RepositoryRoot(text);
  }

  equals(other: RepositoryRoot): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
