export class PolicyPath {
  private constructor(readonly value: string) {}

  static of(text: string): PolicyPath {
    return new PolicyPath(text);
  }

  toString(): string {
    return this.value;
  }
}
