import { KeyTemplate } from "./key-template.value-object.js";
import { KeyValue } from "./key-value.value-object.js";
import type {
  KeyEntry,
  PublishedKeyValues,
} from "./published-keys.value-object.js";

export interface ThresholdsMigration {
  readonly line: string;
  readonly command: string;
}

export class ThresholdsMigrations {
  private constructor(
    private readonly document: unknown,
    private readonly keys: PublishedKeyValues,
  ) {}

  static of(document: unknown, keys: PublishedKeyValues): ThresholdsMigrations {
    return new ThresholdsMigrations(document, keys);
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  private at(trail: string[]): unknown {
    let node = this.document;

    for (const step of trail) {
      if (!this.isPlainObject(node) || !(step in node)) {
        return undefined;
      }

      node = node[step];
    }

    return node;
  }

  private publishedFor(
    name: string,
  ): { entry: KeyEntry; field: string } | null {
    const prefix = `sensors.thresholds.${name}.`;

    for (const published of this.keys) {
      if (
        published.replaces?.startsWith(prefix) === true &&
        published.type !== undefined
      ) {
        return {
          entry: published as KeyEntry,
          field: published.replaces.slice(prefix.length),
        };
      }
    }

    return null;
  }

  private switchHolding(key: string): string | null {
    const holder = key.split(".").slice(0, -1).join(".");

    return this.keys.some(
      (published) =>
        published.type === "boolean" &&
        KeyTemplate.of(published.key).covers(holder),
    )
      ? holder
      : null;
  }

  private isSingleValue(value: unknown): value is string | number | boolean {
    return (
      typeof value === "string" ||
      typeof value === "boolean" ||
      this.isNumber(value)
    );
  }

  private publishedSteps(name: string, entry: unknown): Plan {
    const plan: Plan = { steps: [], notes: [] };
    const found = this.publishedFor(name);

    if (found === null) {
      plan.notes.push(`${name} has no replacement and is dropped`);

      return plan;
    }

    const published = found.entry;

    if (this.at(published.key.split(".")) !== undefined) {
      plan.notes.push(`${published.key} is already set and is left alone`);

      return plan;
    }

    if (entry === "off") {
      const holder = this.switchHolding(published.key);

      if (published.off === true) {
        plan.steps.push(`recognizer config ${published.key} false`);
      } else if (holder !== null) {
        plan.steps.push(`recognizer config ${holder} false`);
      } else {
        plan.notes.push(
          `${name}: off has no equivalent for ${published.key} and is dropped`,
        );
      }

      return plan;
    }

    if (!this.isPlainObject(entry)) {
      plan.notes.push(`${name} had no usable form and is dropped`);

      return plan;
    }

    const value = entry[found.field];

    if (this.isSingleValue(value)) {
      const typed = KeyValue.of(String(value)).typedFor(published);

      if ("reason" in typed) {
        plan.notes.push(
          `${name}.${found.field} ${String(value)} is dropped: ${typed.reason}`,
        );
      } else if (typed.value !== published.default) {
        plan.steps.push(`recognizer config ${published.key} ${typed.value}`);
      }
    } else if (value !== undefined) {
      plan.notes.push(
        `${name}.${found.field} ${JSON.stringify(value)} is dropped: it is not a single value`,
      );
    }

    for (const [field, other] of Object.entries(entry)) {
      if (field !== found.field) {
        plan.notes.push(
          `${name}.${field} ${JSON.stringify(other)} is dropped: no setting replaces it`,
        );
      }
    }

    return plan;
  }

  migration(prefix: (command: string) => string): ThresholdsMigration | null {
    const section = this.at(["sensors", "thresholds"]);

    if (section === undefined) {
      return null;
    }

    const entries = this.isPlainObject(section) ? section : {};
    const plans: Plan[] = [];

    for (const [name, entry] of Object.entries(entries)) {
      plans.push(this.publishedSteps(name, entry));
    }

    const steps = [
      ...plans.flatMap((plan) => plan.steps),
      "recognizer config --unset sensors.thresholds",
    ];
    const notes = plans.flatMap((plan) => plan.notes);
    const tail = notes.length === 0 ? "" : `; ${notes.join("; ")}`;

    return {
      line: `config/sensors/thresholds was retired: the thresholds sensor is gone, a coverage sensor now reports low coverage and a sensor that measures complexity reports it; the fix moves what has a replacement and removes the section${tail}`,
      command: steps.map(prefix).join(" && "),
    };
  }
}

interface Plan {
  readonly steps: string[];
  readonly notes: string[];
}
