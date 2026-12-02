import type { KeyEntry } from "./published-keys.value-object.js";

export class KeyConstraints {
  private constructor(private readonly entry: KeyEntry) {}

  static of(entry: KeyEntry): KeyConstraints {
    return new KeyConstraints(entry);
  }

  describe(): string {
    const entry = this.entry;
    const parts: string[] = [];

    if (entry.type === "enum") {
      parts.push(`one of ${(entry.values ?? []).join(", ")}`);
    } else {
      parts.push(entry.type);
    }

    if (entry.minimum !== undefined) {
      parts.push(`at least ${entry.minimum}`);
    }

    if (entry.exclusiveMinimum !== undefined) {
      parts.push(`above ${entry.exclusiveMinimum}`);
    }

    if (entry.maximum !== undefined) {
      parts.push(`at most ${entry.maximum}`);
    }

    if (entry.exclusiveMaximum !== undefined) {
      parts.push(`below ${entry.exclusiveMaximum}`);
    }

    if (entry.off === true) {
      parts.push("or false to switch it off");
    }

    const text = parts.join(", ");
    const constraints = entry.multi === true ? `list of ${text}` : text;

    if (entry.default !== undefined) {
      return `${constraints}, default ${entry.default}`;
    }

    if (entry.defaults !== undefined) {
      const figures = Object.entries(entry.defaults)
        .map(([name, value]) => `${name} ${value}`)
        .join(", ");

      return `${constraints}, default ${figures}`;
    }

    if (entry.default_text !== undefined) {
      return `${constraints}, default: ${entry.default_text}`;
    }

    return constraints;
  }
}
