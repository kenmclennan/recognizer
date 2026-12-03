export class DocumentCommit {
  private constructor(readonly value: string) {}

  static of(text: string): DocumentCommit {
    return new DocumentCommit(text);
  }

  equals(other: DocumentCommit): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
