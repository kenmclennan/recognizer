export class RunId {
  private static readonly PATTERN =
    /^\d{8}T\d{9}Z-(scan|sense|describe|measure)$/;
  private static readonly FILE_SUFFIX = ".json";

  private constructor(readonly value: string) {}

  static isValid(text: string): boolean {
    return RunId.PATTERN.test(text);
  }

  static parse(text: string): RunId | null {
    return RunId.isValid(text) ? new RunId(text) : null;
  }

  static ofFileName(name: string): string {
    return name.endsWith(RunId.FILE_SUFFIX)
      ? name.slice(0, -RunId.FILE_SUFFIX.length)
      : name;
  }

  fileName(): string {
    return `${this.value}${RunId.FILE_SUFFIX}`;
  }

  equals(other: RunId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
