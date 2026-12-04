import {
  GivenStructureSettings,
  type StructureSettings,
} from "./domain/measurement/structure/structure-settings.value-object.js";
import {
  HUGE_FUNCTION_LIMIT_DEFAULT,
  RETIRED_SETTINGS,
  WARNINGS,
} from "./manifest.js";

export class UsageError extends Error {}

export interface SensorSettings {
  structure: StructureSettings;
  huge_function_limit: number;
}

const TOP = ["duplication", "warnings", "huge_function_limit"];

class RetiredSettings {
  constructor(private readonly keys: readonly string[]) {}

  without(given: Record<string, unknown>): Record<string, unknown> {
    const kept = structuredClone(given);

    for (const key of this.keys) {
      const path = key.split(".");
      const leaf = path.pop() as string;
      let node: unknown = kept;

      for (const step of path) {
        node = isObject(node) ? node[step] : undefined;
      }

      if (isObject(node)) {
        delete node[leaf];
      }
    }

    return kept;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integer(value: unknown, key: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new UsageError(`${key} must be an integer of at least 1`);
  }

  return value;
}

function unknownKeys(
  given: Record<string, unknown>,
  allowed: string[],
  prefix: string,
): void {
  for (const key of Object.keys(given)) {
    if (!allowed.includes(key)) {
      throw new UsageError(`unknown setting ${prefix}${key}`);
    }
  }
}

function switchOrLimit(value: unknown, key: string): void {
  if (typeof value === "boolean") {
    return;
  }

  if (!isObject(value)) {
    throw new UsageError(`${key} must be true, false or a mapping`);
  }

  unknownKeys(value, ["limit"], `${key}.`);

  if (value.limit !== undefined) {
    integer(value.limit, `${key}.limit`);
  }
}

function strings(value: unknown, key: string): void {
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== "string" || item === "")
  ) {
    throw new UsageError(`${key} must be a list of non-empty strings`);
  }
}

function checkOrphan(value: unknown): void {
  if (typeof value === "boolean") {
    return;
  }

  if (!isObject(value)) {
    throw new UsageError("warnings.orphan must be true, false or a mapping");
  }

  unknownKeys(value, ["entry_points", "entry_annotations"], "warnings.orphan.");

  for (const key of ["entry_points", "entry_annotations"]) {
    if (value[key] !== undefined) {
      strings(value[key], `warnings.orphan.${key}`);
    }
  }
}

function checkWarnings(value: unknown): void {
  if (!isObject(value)) {
    throw new UsageError("warnings must be a mapping");
  }

  unknownKeys(value, WARNINGS, "warnings.");

  for (const [key, given] of Object.entries(value)) {
    if (key === "orphan") {
      checkOrphan(given);
    } else if (key === "long_function" || key === "complexity") {
      switchOrLimit(given, `warnings.${key}`);
    } else if (typeof given !== "boolean") {
      throw new UsageError(`warnings.${key} must be true or false`);
    }
  }
}

function checkDuplication(value: unknown): void {
  if (value === false) {
    return;
  }

  if (!isObject(value)) {
    throw new UsageError("duplication must be false or a mapping");
  }

  unknownKeys(
    value,
    ["threshold", "min_lines", "pair_min_lines", "min_nodes"],
    "duplication.",
  );

  const { threshold } = value;

  if (
    threshold !== undefined &&
    (typeof threshold !== "number" || threshold <= 0 || threshold > 1)
  ) {
    throw new UsageError("duplication.threshold must be above 0 and at most 1");
  }

  for (const key of ["min_lines", "pair_min_lines", "min_nodes"]) {
    if (value[key] !== undefined) {
      integer(value[key], `duplication.${key}`);
    }
  }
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

    if (!isObject(parsed)) {
      throw new UsageError("--settings must be a JSON object");
    }

    given = new RetiredSettings(
      RETIRED_SETTINGS.map((setting) => setting.key),
    ).without(parsed);
  }

  unknownKeys(given, TOP, "");

  if (given.warnings !== undefined) {
    checkWarnings(given.warnings);
  }

  if (given.duplication !== undefined) {
    checkDuplication(given.duplication);
  }

  const huge =
    given.huge_function_limit === undefined
      ? HUGE_FUNCTION_LIMIT_DEFAULT
      : integer(given.huge_function_limit, "huge_function_limit");
  const resolved = new GivenStructureSettings(given).resolved();

  if (huge < resolved.long_function_limit) {
    throw new UsageError(
      `huge_function_limit ${huge} is below long_function_limit ${resolved.long_function_limit}`,
    );
  }

  return { structure: resolved, huge_function_limit: huge };
}
