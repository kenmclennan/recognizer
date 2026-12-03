import type { Repository } from "../repository.js";
import type { Measured } from "../run/scan-plan.value-object.js";
import { MeasureKey } from "./measure-key.value-object.js";

export type { Measured };

export interface DocumentFreshness {
  readonly valid: boolean;
  readonly current: string[];
  readonly recorded: string[];
  readonly outOfDate: number;
  readonly stale: boolean;
}

export class Freshness {
  private readonly hashes: ReadonlyMap<string, string>;

  constructor(
    repository: Repository,
    private readonly tests: string | null = null,
  ) {
    this.hashes = repository.scannedHashes();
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
      measured.inputs?.[module] === hash
    );
  }

  moduleOf(key: string): string {
    return new MeasureKey(key).module();
  }

  counts(
    measured: Measured,
    valueKeys: Iterable<string>,
  ): { outOfDate: number; total: number } {
    const modules =
      measured.inputs === undefined
        ? new Set([...valueKeys].map((key) => this.moduleOf(key)))
        : new Set(Object.keys(measured.inputs));
    const listed = [...modules].filter((module) => this.hashes.has(module));

    return {
      outOfDate: listed.filter((module) => !this.current(measured, module))
        .length,
      total: listed.length,
    };
  }

  of(measured: Measured): DocumentFreshness {
    const valid = this.valid(measured);
    const outOfDate = this.counts(measured, []).outOfDate;

    return {
      valid,
      current: [...this.hashes.keys()].filter((module) =>
        this.current(measured, module),
      ),
      recorded: Object.keys(measured.inputs ?? {}).filter((module) =>
        this.hashes.has(module),
      ),
      outOfDate,
      stale: !valid || outOfDate > 0,
    };
  }
}
