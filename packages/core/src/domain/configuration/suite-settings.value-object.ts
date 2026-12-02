import { KeyTemplate } from "./key-template.value-object.js";
import { KeyValue } from "./key-value.value-object.js";
import type { KeyEntry } from "./published-keys.value-object.js";
import { SettingLeaves } from "./setting-leaves.value-object.js";

export type SuiteValues = Record<string, unknown>;

export interface RefusedValue {
  readonly field: string;
  readonly value: string;
  readonly allowed: string[];
  readonly reason: string;
  readonly path: string;
}

type SuiteKeys = readonly { key: string; values?: string[] }[];

const SUITE_KEY_PREFIX = "tests.<name>.";

const TYPED_SUITE_KEYS = new Set([
  "name",
  "language",
  "directory",
  "command",
  "activate",
  "env",
  "runner",
]);

export class SuiteSettings {
  private constructor(private readonly keys: SuiteKeys) {}

  static of(keys: SuiteKeys): SuiteSettings {
    return new SuiteSettings(keys);
  }

  leaves(): string[] {
    return this.keys
      .filter(
        (entry) =>
          entry.key.startsWith(SUITE_KEY_PREFIX) && entry.values !== undefined,
      )
      .map((entry) => entry.key.slice(SUITE_KEY_PREFIX.length))
      .filter((leaf) => !leaf.includes("<"));
  }

  refused(suite: SuiteValues): RefusedValue[] {
    return this.leaves().flatMap((leaf) => {
      const value = suite[leaf];
      const published = this.keys.find(
        (entry) => entry.key === `${SUITE_KEY_PREFIX}${leaf}`,
      )?.values;

      if (typeof value !== "string" || published === undefined) {
        return [];
      }

      const typed = KeyValue.of(value).typedFor({
        type: "enum",
        values: published,
      } as KeyEntry);

      return "reason" in typed
        ? [
            {
              field: leaf.replaceAll(".", " "),
              value,
              allowed: published,
              reason: typed.reason,
              path: leaf.replaceAll(".", "/"),
            },
          ]
        : [];
    });
  }

  unpublishedValues(document: unknown): string[] {
    const tests = (document as { tests?: unknown } | null)?.tests;

    if (!Array.isArray(tests)) {
      return [];
    }

    const leaves = this.leaves();

    return tests.flatMap((suite, index) => {
      if (typeof suite !== "object" || suite === null) {
        return [];
      }

      const record = suite as Record<string, unknown>;
      const name =
        typeof record.name === "string" ? record.name : String(index);
      const given = Object.fromEntries(
        leaves.map((leaf) => [leaf, this.leafValue(record, leaf)]),
      );

      return this.refused(given).map(
        (refused) =>
          `config/tests/${index}/${refused.path} ${refused.reason} (suite ${name})`,
      );
    });
  }

  unpublishedKeys(document: unknown): string[] {
    const tests = (document as { tests?: unknown } | null)?.tests;
    const published = this.keys
      .filter((entry) => entry.key.startsWith(SUITE_KEY_PREFIX))
      .map((entry) => KeyTemplate.of(entry.key.slice(SUITE_KEY_PREFIX.length)));

    if (!Array.isArray(tests) || published.length === 0) {
      return [];
    }

    return tests.flatMap((suite, index) => {
      if (typeof suite !== "object" || suite === null) {
        return [];
      }

      const record = suite as Record<string, unknown>;
      const name =
        typeof record.name === "string" ? record.name : String(index);

      return Object.entries(record)
        .filter(([key]) => !TYPED_SUITE_KEYS.has(key))
        .flatMap(([key, value]) => SettingLeaves.under(value, [key]).keys())
        .filter((leaf) => !published.some((entry) => entry.covers(leaf)))
        .map(
          (leaf) =>
            `config/tests/${index}/${leaf.replaceAll(".", "/")} is not a key any registered plugin publishes (suite ${name})`,
        );
    });
  }

  private leafValue(record: Record<string, unknown>, leaf: string): unknown {
    let current: unknown = record;

    for (const segment of leaf.split(".")) {
      if (typeof current !== "object" || current === null) {
        return undefined;
      }

      current = (current as Record<string, unknown>)[segment];
    }

    return current;
  }
}
