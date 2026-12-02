export class PolicyGlobs {
  private constructor(
    private readonly value: unknown,
    private readonly where: string,
  ) {}

  static of(value: unknown, where: string): PolicyGlobs {
    return new PolicyGlobs(value, where);
  }

  private isNonEmptyString(item: unknown): item is string {
    return typeof item === "string" && item.trim() !== "";
  }

  read(errors: string[]): string[] {
    const items = Array.isArray(this.value) ? this.value : [this.value];
    const globs: string[] = [];

    for (const item of items) {
      if (this.isNonEmptyString(item)) {
        globs.push(item);
      } else {
        errors.push(`${this.where}: every glob must be a non-empty string`);
      }
    }

    return globs;
  }
}
