import {
  CORE_DESCRIBING_KEYS,
  type DescribingValues,
  type PublishedValue,
} from "./app-setting-values.specification.js";
import { CoreSettings } from "./core-settings.value-object.js";

export class StoredSection {
  private constructor(
    private readonly stored: Record<string, unknown>,
    private readonly core: CoreSettings,
  ) {}

  static of(stored: Record<string, unknown>): StoredSection {
    return new StoredSection(stored, CoreSettings.machine());
  }

  describingValues(): DescribingValues {
    return {
      batch_size: this.storedOr<number>("describing.batch_size"),
      confirm_above_usd: this.storedOr<number>("describing.confirm_above_usd"),
    };
  }

  setupValues(): { model: string } {
    return { model: this.storedOr<string>("setup.model") };
  }

  describerValues(
    published: readonly unknown[],
  ): Record<string, PublishedValue> {
    const values: Record<string, PublishedValue> = {};

    for (const entry of published) {
      if (!this.isRecord(entry) || entry.scope !== "machine") {
        continue;
      }

      const { key } = entry;

      if (typeof key !== "string") {
        continue;
      }

      const held = this.stored[key];

      if (held !== undefined && this.isScalar(held)) {
        values[key] = held;
      } else if (this.isScalar(entry.default)) {
        values[key] = entry.default;
      }
    }

    return values;
  }

  describingValuesFrom(published: readonly unknown[]): {
    concurrentRuns: number;
    values: Record<string, PublishedValue>;
  } {
    const values = this.describerValues(published);

    for (const [key, value] of Object.entries(this.stored)) {
      if (
        !(key in values) &&
        !CORE_DESCRIBING_KEYS.includes(key) &&
        this.isScalar(value)
      ) {
        values[key] = value;
      }
    }

    return { concurrentRuns: this.describingValues().batch_size, values };
  }

  private storedOr<T>(key: string): T {
    const field = key.split(".")[1] as string;

    return (
      this.stored[field] !== undefined
        ? this.stored[field]
        : this.core.setting(key).default
    ) as T;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private isScalar(value: unknown): value is PublishedValue {
    return (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    );
  }
}
