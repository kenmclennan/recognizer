import { InvalidEntity } from "../invalid-entity.js";

export class PluginName {
  static readonly BODY = "[a-z0-9][a-z0-9_-]*";
  static readonly PATTERN = new RegExp(`^${PluginName.BODY}$`);
  static readonly MAX_LENGTH = 64;
  static readonly BOUNDED_PATTERN =
    `^[a-z0-9][a-z0-9_-]{0,${PluginName.MAX_LENGTH - 1}}$`;
  static readonly RULE =
    `matches ${PluginName.PATTERN.source} and is at most ${PluginName.MAX_LENGTH} characters`;

  private constructor(readonly value: string) {}

  static isValid(text: string): boolean {
    return (
      PluginName.PATTERN.test(text) && text.length <= PluginName.MAX_LENGTH
    );
  }

  static parse(text: string): PluginName | null {
    return PluginName.isValid(text) ? new PluginName(text) : null;
  }

  static of(text: string): PluginName {
    const name = PluginName.parse(text);

    if (name === null) {
      throw new InvalidEntity("PluginName", PluginName.RULE, text);
    }

    return name;
  }

  equals(other: PluginName): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
