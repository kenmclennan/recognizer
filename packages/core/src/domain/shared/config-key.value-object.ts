export type ConfigKeyNoun = "key" | "section";

export class ConfigKey {
  private constructor(private readonly parts: readonly string[]) {}

  static segmentsOf(text: string): string[] {
    return text.split(".");
  }

  static parse(
    text: string,
    noun: ConfigKeyNoun,
  ): { key: ConfigKey } | { reason: string } {
    const parts = ConfigKey.segmentsOf(text);

    if (parts.includes("")) {
      return { reason: `a ${noun} is dotted names with none empty` };
    }

    return { key: new ConfigKey(parts) };
  }

  segments(): string[] {
    return [...this.parts];
  }

  toString(): string {
    return this.parts.join(".");
  }
}
