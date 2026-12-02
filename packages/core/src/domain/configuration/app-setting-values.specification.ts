import { CoreSettings } from "./core-settings.value-object.js";

export interface AppSettingSections {
  readonly describing: unknown;
  readonly setup: unknown;
}

export class AppSettingValues {
  private constructor(private readonly core: CoreSettings) {}

  static machine(): AppSettingValues {
    return new AppSettingValues(CoreSettings.machine());
  }

  isSatisfiedBy(settings: AppSettingSections): boolean {
    return this.appSettingsProblem(settings) === null;
  }

  appSettingsProblem(settings: AppSettingSections): string | null {
    return (
      (this.isPresent(settings.describing)
        ? this.describingProblem(settings.describing)
        : null) ??
      (this.isPresent(settings.setup)
        ? this.setupProblem(settings.setup)
        : null)
    );
  }

  describingProblem(value: unknown): string | null {
    if (!this.isRecord(value)) {
      return "describing must be an object";
    }

    const { batch_size: runs, confirm_above_usd: confirm } = value;
    const batch = this.bounds("describing.batch_size");
    const spend = this.bounds("describing.confirm_above_usd");

    return (
      this.firstPublishedProblem(value) ??
      (this.isPresent(runs) &&
      (typeof runs !== "number" ||
        !Number.isInteger(runs) ||
        runs < batch.minimum ||
        runs > batch.maximum)
        ? `describing.batch_size must be a whole number from ${batch.minimum} to ${batch.maximum}`
        : null) ??
      (this.isPresent(confirm) &&
      (typeof confirm !== "number" ||
        !Number.isFinite(confirm) ||
        confirm < spend.minimum ||
        confirm > spend.maximum)
        ? `describing.confirm_above_usd must be a number from ${spend.minimum} to ${spend.maximum}`
        : null)
    );
  }

  setupProblem(value: unknown): string | null {
    if (!this.isRecord(value)) {
      return "setup must be an object";
    }

    return this.isPresent(value.model)
      ? this.argumentProblem("setup.model", value.model)
      : null;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private isPresent(value: unknown): boolean {
    return value !== undefined;
  }

  private bounds(key: string): { minimum: number; maximum: number } {
    const { minimum, maximum } = this.core.setting(key);

    return { minimum: minimum as number, maximum: maximum as number };
  }

  private argumentProblem(key: string, value: unknown): string | null {
    return typeof value !== "string" ||
      value === "" ||
      value.startsWith("-") ||
      /\s/.test(value)
      ? `${key} must be a non-empty name with no whitespace and no leading -`
      : null;
  }

  private publishedProblem(key: string, value: unknown): string | null {
    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    ) {
      return `describing.${key} must be a string, a number or a true/false value`;
    }

    return typeof value === "string"
      ? this.argumentProblem(`describing.${key}`, value)
      : null;
  }

  private firstPublishedProblem(value: Record<string, unknown>): string | null {
    for (const [key, one] of Object.entries(value)) {
      if (!CORE_DESCRIBING_KEYS.includes(key) && this.isPresent(one)) {
        const problem = this.publishedProblem(key, one);

        if (problem !== null) {
          return problem;
        }
      }
    }

    return null;
  }
}

export const CORE_DESCRIBING_KEYS = ["batch_size", "confirm_above_usd"];

export type PublishedValue = string | number | boolean;

export interface DescribingValues {
  readonly batch_size: number;
  readonly confirm_above_usd: number;
}
