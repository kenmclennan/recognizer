export interface Diagnosis {
  readonly code: string;
  readonly line: string;
  readonly suite?: string;
  readonly fix?: string;
  readonly failing?: {
    readonly count?: number;
    readonly names: readonly string[];
  };
  readonly unmeasured?: boolean;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function failingOf(value: unknown): Diagnosis["failing"] | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const { count, names } = value as Record<string, unknown>;

  if (!Array.isArray(names) || !names.every(nonEmpty)) {
    return null;
  }

  return {
    names,
    ...(typeof count === "number" && Number.isInteger(count) && count >= 1
      ? { count }
      : {}),
  };
}

export function readDiagnosis(value: unknown): Diagnosis | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const { code, line, fix, failing, unmeasured, suite } = value as Record<
    string,
    unknown
  >;

  if (
    !nonEmpty(code) ||
    !nonEmpty(line) ||
    (fix !== undefined && !nonEmpty(fix)) ||
    (suite !== undefined && !nonEmpty(suite)) ||
    (unmeasured !== undefined && typeof unmeasured !== "boolean")
  ) {
    return null;
  }

  const names = failing === undefined ? undefined : failingOf(failing);

  if (names === null) {
    return null;
  }

  return {
    code,
    line,
    ...(suite === undefined ? {} : { suite }),
    ...(fix === undefined ? {} : { fix }),
    ...(unmeasured === undefined ? {} : { unmeasured }),
    ...(names === undefined ? {} : { failing: names }),
  };
}
