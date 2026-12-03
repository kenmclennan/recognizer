export class WindowId {
  private constructor(readonly value: string) {}

  static of(text: string): WindowId {
    return new WindowId(text);
  }

  equals(other: WindowId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
