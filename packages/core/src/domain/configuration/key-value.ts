import type { KeyEntry } from "./published-keys.js";

export type Typed = { value: string | number | boolean } | { reason: string };

export function typedValue(entry: KeyEntry, raw: string): Typed {
  const number = (): number | null =>
    /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(raw) &&
    Number.isFinite(Number(raw))
      ? Number(raw)
      : null;

  if (entry.type === "boolean") {
    return raw === "true" || raw === "false"
      ? { value: raw === "true" }
      : { reason: `${raw} is not true or false` };
  }

  if (entry.type === "enum") {
    const values = entry.values ?? [];

    return values.includes(raw)
      ? { value: raw }
      : {
          reason: `${raw} is not allowed; allowed values: ${values.join(", ")}`,
        };
  }

  if (entry.type === "integer" || entry.type === "number") {
    if (entry.off === true && raw === "false") {
      return { value: false };
    }

    if (entry.type === "integer" && !/^[+-]?\d+$/.test(raw)) {
      return { reason: `${raw} is not an integer` };
    }

    const parsed = number();

    if (parsed === null) {
      return { reason: `${raw} is not a number` };
    }

    const bound = outOfBounds(entry, parsed, raw);

    return bound === null ? { value: parsed } : { reason: bound };
  }

  if (raw === "") {
    return { reason: "must not be empty" };
  }

  if (entry.type === "path") {
    if (raw.startsWith("/")) {
      return {
        reason: `${raw} is absolute; it must be relative to the repository`,
      };
    }

    if (raw.split("/").includes("..")) {
      return { reason: `${raw} must not contain a .. segment` };
    }
  }

  return { value: raw };
}

export function outOfBounds(
  entry: KeyEntry,
  value: number,
  raw: string,
): string | null {
  if (entry.minimum !== undefined && value < entry.minimum) {
    return `${raw} is below the minimum ${entry.minimum}`;
  }

  if (entry.exclusiveMinimum !== undefined && value <= entry.exclusiveMinimum) {
    return `${raw} must be above ${entry.exclusiveMinimum}`;
  }

  if (entry.maximum !== undefined && value > entry.maximum) {
    return `${raw} is above the maximum ${entry.maximum}`;
  }

  if (entry.exclusiveMaximum !== undefined && value >= entry.exclusiveMaximum) {
    return `${raw} must be below ${entry.exclusiveMaximum}`;
  }

  return null;
}

export type SuiteValues = Record<string, unknown>;

export interface RefusedValue {
  field: string;
  value: string;
  allowed: string[];
  reason: string;
  path: string;
}

const SUITE_KEY_PREFIX = "tests.<name>.";

type PublishedKeys = readonly { key: string; values?: string[] }[];

export function suiteLeaves(keys: PublishedKeys): string[] {
  return keys
    .filter(
      (entry) =>
        entry.key.startsWith(SUITE_KEY_PREFIX) && entry.values !== undefined,
    )
    .map((entry) => entry.key.slice(SUITE_KEY_PREFIX.length))
    .filter((leaf) => !leaf.includes("<"));
}

export function refusedSuiteValues(
  suite: SuiteValues,
  keys: PublishedKeys,
): RefusedValue[] {
  return suiteLeaves(keys).flatMap((leaf) => {
    const value = suite[leaf];
    const published = keys.find(
      (entry) => entry.key === `${SUITE_KEY_PREFIX}${leaf}`,
    )?.values;

    if (typeof value !== "string" || published === undefined) {
      return [];
    }

    const typed = typedValue(
      { type: "enum", values: published } as KeyEntry,
      value,
    );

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

function leafValue(record: Record<string, unknown>, leaf: string): unknown {
  let current: unknown = record;

  for (const segment of leaf.split(".")) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

export function unpublishedValues(
  document: unknown,
  keys: PublishedKeys,
): string[] {
  const tests = (document as { tests?: unknown } | null)?.tests;

  if (!Array.isArray(tests)) {
    return [];
  }

  const leaves = suiteLeaves(keys);

  return tests.flatMap((suite, index) => {
    if (typeof suite !== "object" || suite === null) {
      return [];
    }

    const record = suite as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name : String(index);
    const given = Object.fromEntries(
      leaves.map((leaf) => [leaf, leafValue(record, leaf)]),
    );

    return refusedSuiteValues(given, keys).map(
      (refused) =>
        `config/tests/${index}/${refused.path} ${refused.reason} (suite ${name})`,
    );
  });
}

const TYPED_SUITE_KEYS = new Set([
  "name",
  "language",
  "directory",
  "command",
  "activate",
  "env",
  "runner",
]);

export function unpublishedSuiteKeys(
  document: unknown,
  keys: PublishedKeys,
): string[] {
  const tests = (document as { tests?: unknown } | null)?.tests;
  const published = keys
    .filter((entry) => entry.key.startsWith(SUITE_KEY_PREFIX))
    .map((entry) => entry.key.slice(SUITE_KEY_PREFIX.length));

  if (!Array.isArray(tests) || published.length === 0) {
    return [];
  }

  return tests.flatMap((suite, index) => {
    if (typeof suite !== "object" || suite === null) {
      return [];
    }

    const record = suite as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name : String(index);

    return Object.entries(record)
      .filter(([key]) => !TYPED_SUITE_KEYS.has(key))
      .flatMap(([key, value]) => leafKeys(value, [key]))
      .filter((leaf) => !published.some((entry) => covers(entry, leaf)))
      .map(
        (leaf) =>
          `config/tests/${index}/${leaf.replaceAll(".", "/")} is not a key any registered plugin publishes (suite ${name})`,
      );
  });
}

export interface RetiredSetting {
  key: string;
  reason: string;
}

function leafKeys(value: unknown, trail: string[]): string[] {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([name, inner]) =>
      leafKeys(inner, [...trail, name]),
    );
  }

  return trail.length === 0 ? [] : [trail.join(".")];
}

function covers(published: string, set: string): boolean {
  const wanted = published.split(".");
  const given = set.split(".");

  return (
    wanted.length === given.length &&
    wanted.every(
      (part, at) => /^<[a-z][a-z0-9_]*>$/.test(part) || part === given[at],
    )
  );
}

export function retiredSettings(
  document: unknown,
  keys: readonly { key: string; retired?: string }[],
): RetiredSetting[] {
  const retired = keys.filter(
    (entry): entry is { key: string; retired: string } =>
      entry.retired !== undefined,
  );

  return leafKeys(document, []).flatMap((set) => {
    const hit = retired.find((entry) => covers(entry.key, set));

    return hit === undefined ? [] : [{ key: set, reason: hit.retired }];
  });
}
