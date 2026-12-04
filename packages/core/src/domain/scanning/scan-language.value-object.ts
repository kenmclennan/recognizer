export class ScanLanguage {
  private constructor(readonly value: string) {}

  static of(text: string): ScanLanguage {
    return new ScanLanguage(text);
  }

  equals(other: ScanLanguage): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
