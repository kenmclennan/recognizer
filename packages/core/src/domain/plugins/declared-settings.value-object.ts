import {
  ProblemFix,
  ProblemSubject,
  type RawProblem,
} from "./setup-problem.value-object.js";

interface SettingEntry {
  readonly key: string;
  readonly type: string;
  readonly values?: string[];
  readonly multi?: boolean;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly maximum?: number;
  readonly exclusiveMaximum?: number;
  readonly off?: boolean;
}

interface SettingLeaf {
  readonly keys: string[];
  readonly value: unknown;
}

class DeclaredSetting {
  constructor(private readonly entry: SettingEntry) {}

  matches(keys: readonly string[]): boolean {
    const segments = this.entry.key.split(".");

    return (
      segments.length === keys.length &&
      segments.every(
        (segment, at) => /^<[^>]+>$/.test(segment) || segment === keys[at],
      )
    );
  }

  breaks(value: unknown): string | null {
    const entry = this.entry;

    if (entry.type === "boolean") {
      return typeof value === "boolean" ? null : "must be true or false";
    }

    if (entry.type === "integer" || entry.type === "number") {
      return this.breaksNumber(value);
    }

    if (typeof value !== "string") {
      return "must be text";
    }

    if (entry.type === "enum" && !(entry.values ?? []).includes(value)) {
      return `must be one of ${(entry.values ?? []).join(", ")}`;
    }

    return null;
  }

  private breaksNumber(value: unknown): string | null {
    const entry = this.entry;

    if (entry.off === true && value === false) {
      return null;
    }

    if (
      typeof value !== "number" ||
      (entry.type === "integer" && !Number.isInteger(value))
    ) {
      return `must be ${entry.type === "integer" ? "an integer" : "a number"}`;
    }

    if (entry.minimum !== undefined && value < entry.minimum) {
      return `must be at least ${entry.minimum}`;
    }

    if (
      entry.exclusiveMinimum !== undefined &&
      value <= entry.exclusiveMinimum
    ) {
      return `must be above ${entry.exclusiveMinimum}`;
    }

    if (entry.maximum !== undefined && value > entry.maximum) {
      return `must be at most ${entry.maximum}`;
    }

    if (
      entry.exclusiveMaximum !== undefined &&
      value >= entry.exclusiveMaximum
    ) {
      return `must be below ${entry.exclusiveMaximum}`;
    }

    return null;
  }
}

export class DeclaredSettings {
  private readonly declared: DeclaredSetting[];

  constructor(declared: readonly unknown[]) {
    this.declared = (declared as SettingEntry[]).map(
      (entry) => new DeclaredSetting(entry),
    );
  }

  problems(subject: string, settings: Record<string, unknown>): RawProblem[] {
    const owner = new ProblemSubject(subject);

    return DeclaredSettings.leaves(settings, []).flatMap(({ keys, value }) => {
      const key = keys.join(".");
      const setting = this.declared.find((one) => one.matches(keys));

      if (setting === undefined) {
        return [
          owner.problem(
            "plugin-settings",
            `${subject} has no setting ${key}`,
            new ProblemFix(
              `remove ${key} from sensors.${subject} or correct its name`,
            ),
          ),
        ];
      }

      const items = Array.isArray(value) ? value : [value];
      const wrong = items
        .map((item) => setting.breaks(item))
        .find((reason) => reason !== null);

      return wrong === undefined || wrong === null
        ? []
        : [
            owner.problem(
              "plugin-settings",
              `${subject} setting ${key} ${wrong}`,
              new ProblemFix(`correct ${key} in sensors.${subject}`),
            ),
          ];
    });
  }

  private static leaves(value: unknown, keys: string[]): SettingLeaf[] {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return Object.entries(value).flatMap(([key, inner]) =>
        DeclaredSettings.leaves(inner, [...keys, key]),
      );
    }

    return [{ keys, value }];
  }
}
