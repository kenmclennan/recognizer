import { machineSetting } from "./core-settings.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bounds(key: string): { minimum: number; maximum: number } {
  const { minimum, maximum } = machineSetting(key);

  return { minimum: minimum as number, maximum: maximum as number };
}

function argumentProblem(key: string, value: unknown): string | null {
  return typeof value !== "string" ||
    value === "" ||
    value.startsWith("-") ||
    /\s/.test(value)
    ? `${key} must be a non-empty name with no whitespace and no leading -`
    : null;
}

export const CORE_DESCRIBING_KEYS = ["batch_size", "confirm_above_usd"];

export type PublishedValue = string | number | boolean;

function publishedProblem(key: string, value: unknown): string | null {
  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean"
  ) {
    return `describing.${key} must be a string, a number or a true/false value`;
  }

  return typeof value === "string"
    ? argumentProblem(`describing.${key}`, value)
    : null;
}

function isPresent(value: unknown): boolean {
  return value !== undefined;
}

function firstPublishedProblem(value: Record<string, unknown>): string | null {
  for (const [key, one] of Object.entries(value)) {
    if (!CORE_DESCRIBING_KEYS.includes(key) && isPresent(one)) {
      const problem = publishedProblem(key, one);

      if (problem !== null) {
        return problem;
      }
    }
  }

  return null;
}

export function describingProblem(value: unknown): string | null {
  if (!isRecord(value)) {
    return "describing must be an object";
  }

  const { batch_size: runs, confirm_above_usd: confirm } = value;
  const batch = bounds("describing.batch_size");
  const spend = bounds("describing.confirm_above_usd");

  return (
    firstPublishedProblem(value) ??
    (isPresent(runs) &&
    (typeof runs !== "number" ||
      !Number.isInteger(runs) ||
      runs < batch.minimum ||
      runs > batch.maximum)
      ? `describing.batch_size must be a whole number from ${batch.minimum} to ${batch.maximum}`
      : null) ??
    (isPresent(confirm) &&
    (typeof confirm !== "number" ||
      !Number.isFinite(confirm) ||
      confirm < spend.minimum ||
      confirm > spend.maximum)
      ? `describing.confirm_above_usd must be a number from ${spend.minimum} to ${spend.maximum}`
      : null)
  );
}

export function setupProblem(value: unknown): string | null {
  if (!isRecord(value)) {
    return "setup must be an object";
  }

  return isPresent(value.model)
    ? argumentProblem("setup.model", value.model)
    : null;
}

export function appSettingsProblem(settings: {
  describing: unknown;
  setup: unknown;
}): string | null {
  return (
    (isPresent(settings.describing)
      ? describingProblem(settings.describing)
      : null) ??
    (isPresent(settings.setup) ? setupProblem(settings.setup) : null)
  );
}

export interface DescribingValues {
  batch_size: number;
  confirm_above_usd: number;
}

function storedOr<T>(stored: Record<string, unknown>, key: string): T {
  const field = key.split(".")[1] as string;

  return (
    isPresent(stored[field]) ? stored[field] : machineSetting(key).default
  ) as T;
}

export function describingValues(
  stored: Record<string, unknown>,
): DescribingValues {
  return {
    batch_size: storedOr<number>(stored, "describing.batch_size"),
    confirm_above_usd: storedOr<number>(stored, "describing.confirm_above_usd"),
  };
}

function isScalar(value: unknown): value is PublishedValue {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

export function describerValues(
  stored: Record<string, unknown>,
  published: readonly unknown[],
): Record<string, PublishedValue> {
  const values: Record<string, PublishedValue> = {};

  for (const entry of published) {
    if (!isRecord(entry) || entry.scope !== "machine") {
      continue;
    }

    const { key } = entry;

    if (typeof key !== "string") {
      continue;
    }

    if (isPresent(stored[key]) && isScalar(stored[key])) {
      values[key] = stored[key];
    } else if (isScalar(entry.default)) {
      values[key] = entry.default;
    }
  }

  return values;
}

export function setupValues(stored: Record<string, unknown>): {
  model: string;
} {
  return { model: storedOr<string>(stored, "setup.model") };
}
