export class ResponsibilitiesDigest {
  private constructor(readonly value: string) {}

  static of(text: string): ResponsibilitiesDigest {
    return new ResponsibilitiesDigest(text);
  }

  toString(): string {
    return this.value;
  }
}
