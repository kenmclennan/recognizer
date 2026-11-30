export class ViewName {
  static readonly MAX_LENGTH = 64;

  private static readonly PATTERN = new RegExp(
    `^[A-Za-z0-9][A-Za-z0-9_-]{0,${ViewName.MAX_LENGTH - 1}}$`,
  );

  static isValid(text: string): boolean {
    return ViewName.PATTERN.test(text);
  }

  static parse(text: string): ViewName | null {
    return ViewName.isValid(text) ? new ViewName(text) : null;
  }

  private constructor(readonly value: string) {}

  toString(): string {
    return this.value;
  }
}
