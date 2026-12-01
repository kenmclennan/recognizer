import {
  HUGE_FUNCTION_LIMIT_DEFAULT,
  LONG_FUNCTION_LIMIT_DEFAULT,
} from "./manifest.js";

export class UsageError extends Error {}

export interface SensorSettings {
  long_function_limit: number;
  huge_function_limit: number;
}

const KEYS = ["long_function_limit", "huge_function_limit"];

function limit(value: unknown, key: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new UsageError(`${key} must be an integer of at least 1`);
  }

  return value;
}

export function parseSettings(text: string | null): SensorSettings {
  let given: Record<string, unknown> = {};

  if (text !== null) {
    let parsed: unknown;

    try {
      parsed = JSON.parse(text);
    } catch {
      throw new UsageError("--settings must be a JSON object");
    }

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new UsageError("--settings must be a JSON object");
    }

    given = parsed as Record<string, unknown>;
  }

  for (const key of Object.keys(given)) {
    if (!KEYS.includes(key)) {
      throw new UsageError(`unknown setting ${key}`);
    }
  }

  const long =
    given.long_function_limit === undefined
      ? LONG_FUNCTION_LIMIT_DEFAULT
      : limit(given.long_function_limit, "long_function_limit");
  const huge =
    given.huge_function_limit === undefined
      ? HUGE_FUNCTION_LIMIT_DEFAULT
      : limit(given.huge_function_limit, "huge_function_limit");

  if (huge < long) {
    throw new UsageError(
      `huge_function_limit ${huge} is below long_function_limit ${long}`,
    );
  }

  return { long_function_limit: long, huge_function_limit: huge };
}
