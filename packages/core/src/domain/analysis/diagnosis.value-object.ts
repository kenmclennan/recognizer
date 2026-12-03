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

export class DiagnosisReading {
  constructor(private readonly value: unknown) {}

  diagnosis(): Diagnosis | null {
    const value = this.value;

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }

    const { code, line, fix, failing, unmeasured, suite } = value as Record<
      string,
      unknown
    >;

    if (
      !this.nonEmpty(code) ||
      !this.nonEmpty(line) ||
      (fix !== undefined && !this.nonEmpty(fix)) ||
      (suite !== undefined && !this.nonEmpty(suite)) ||
      (unmeasured !== undefined && typeof unmeasured !== "boolean")
    ) {
      return null;
    }

    const names = failing === undefined ? undefined : this.failingOf(failing);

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

  private nonEmpty(value: unknown): value is string {
    return typeof value === "string" && value !== "";
  }

  private failingOf(value: unknown): Diagnosis["failing"] | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }

    const { count, names } = value as Record<string, unknown>;

    if (!Array.isArray(names) || !names.every((one) => this.nonEmpty(one))) {
      return null;
    }

    return {
      names,
      ...(typeof count === "number" && Number.isInteger(count) && count >= 1
        ? { count }
        : {}),
    };
  }
}
