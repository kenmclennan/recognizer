import type { Repository } from "../repository.js";
import type { Measured } from "../run/scan-plan.value-object.js";

export type { Measured };

export interface DocumentFreshness {
  readonly valid: boolean;
  readonly current: readonly string[];
  readonly recorded: readonly string[];
  readonly outOfDate: readonly string[];
  readonly stale: boolean;
}

export type FreshnessKind = "current" | "stale" | "never-run" | "checking";

export interface FreshnessView {
  readonly state: FreshnessKind;
  readonly outOfDate: readonly string[];
}

export class Staleness {
  private readonly hashes: ReadonlyMap<string, string>;
  private readonly edited: ReadonlySet<string>;

  constructor(
    repository: Repository,
    private readonly tests: string | null,
    edited: Iterable<string> = [],
  ) {
    this.hashes = repository.scannedHashes();
    this.edited = new Set(edited);
  }

  static checking(): FreshnessView {
    return { state: "checking", outOfDate: [] };
  }

  static unscanned(measured: Measured | null): FreshnessView {
    return measured === null
      ? { state: "never-run", outOfDate: [] }
      : {
          state: "stale",
          outOfDate: Object.keys(measured.inputs ?? {}).sort(),
        };
  }

  valid(measured: Measured): boolean {
    return (
      measured.inputs !== undefined &&
      (measured.tests === undefined || measured.tests === this.tests)
    );
  }

  current(measured: Measured, module: string): boolean {
    const hash = this.hashes.get(module);

    return (
      this.valid(measured) &&
      hash !== undefined &&
      measured.inputs?.[module] === hash &&
      !this.edited.has(module)
    );
  }

  recorded(measured: Measured): string[] {
    return Object.keys(measured.inputs ?? {}).filter((module) =>
      this.hashes.has(module),
    );
  }

  outOfDate(measured: Measured): string[] {
    if (!this.valid(measured)) {
      return [...this.hashes.keys()].sort();
    }

    return this.recorded(measured)
      .filter((module) => !this.current(measured, module))
      .sort();
  }

  stale(measured: Measured): boolean {
    return !this.valid(measured) || this.outOfDate(measured).length > 0;
  }

  of(measured: Measured): DocumentFreshness {
    return {
      valid: this.valid(measured),
      current: [...this.hashes.keys()].filter((module) =>
        this.current(measured, module),
      ),
      recorded: this.recorded(measured),
      outOfDate: this.outOfDate(measured),
      stale: this.stale(measured),
    };
  }

  view(measured: Measured | null): FreshnessView {
    if (measured === null) {
      return { state: "never-run", outOfDate: [] };
    }

    return this.stale(measured)
      ? { state: "stale", outOfDate: this.outOfDate(measured) }
      : { state: "current", outOfDate: [] };
  }
}
