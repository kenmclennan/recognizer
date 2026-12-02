export class ScanLocation {
  private constructor(readonly value: string) {}

  static of(text: string): ScanLocation {
    return new ScanLocation(text);
  }

  toString(): string {
    return this.value;
  }
}
