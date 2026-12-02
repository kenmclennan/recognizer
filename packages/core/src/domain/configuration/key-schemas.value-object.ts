import { KeyPattern } from "./key-pattern.value-object.js";
import type {
  KeySchema,
  PublishedKey,
  PublishedKeys,
  PublishedSection,
} from "./published-keys.value-object.js";

export class KeySchemas {
  private constructor(private readonly schemas: readonly KeySchema[]) {}

  static of(schemas: readonly KeySchema[]): KeySchemas {
    return new KeySchemas(schemas);
  }

  publish(subject: "config" | "policy"): PublishedKeys {
    const keys: PublishedKey[] = [];
    const sections: PublishedSection[] = [];

    for (const schema of this.schemas) {
      for (const key of schema.keys) {
        keys.push({
          ...key,
          owner: schema.owner,
          segments: KeyPattern.compile(
            schema.owner,
            schema.placeholders,
            key.key,
          ).parts(),
        });
      }

      for (const section of schema.sections) {
        sections.push({
          ...section,
          owner: schema.owner,
          segments: KeyPattern.compile(
            schema.owner,
            schema.placeholders,
            section.key,
          ).parts(),
        });
      }
    }

    for (const [at, a] of keys.entries()) {
      for (const b of keys.slice(at + 1)) {
        if (KeyPattern.of(a.segments).collidesWith(KeyPattern.of(b.segments))) {
          throw new Error(
            `the key schemas publish keys that match the same typed key: ${a.key} (${a.owner}) and ${b.key} (${b.owner})`,
          );
        }
      }
    }

    return { keys, sections, notAnswering: null, subject };
  }

  compile(): void {
    for (const schema of this.schemas) {
      for (const entry of [...schema.keys, ...schema.sections]) {
        KeyPattern.compile(schema.owner, schema.placeholders, entry.key);
      }
    }
  }
}
