export class BaselineDigest {
  private constructor(readonly value: string) {}

  static of(text: string): BaselineDigest {
    return new BaselineDigest(text);
  }

  toString(): string {
    return this.value;
  }
}
