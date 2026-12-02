import { Baseline } from "./baseline.entity.js";
import type { BaselineEntry } from "./baseline-entry.value-object.js";

export interface Keyed {
  readonly keys: readonly string[];
}

export interface Fresh<T> {
  readonly candidate: T;
  readonly fresh: ReadonlySet<string>;
  readonly grown: boolean;
}

export class Ranking<T extends Keyed> {
  private constructor(
    readonly fresh: readonly Fresh<T>[],
    readonly fixed: readonly BaselineEntry[],
  ) {}

  static of<T extends Keyed>(
    current: readonly T[],
    baseline: readonly BaselineEntry[] | null,
  ): Ranking<T> {
    const accepted = new Set(
      (baseline ?? []).map((entry) => Baseline.keyOf(entry)),
    );
    const present = new Set(current.flatMap((one) => one.keys));
    const fixed = (baseline ?? [])
      .filter((entry) => !present.has(Baseline.keyOf(entry)))
      .sort((a, b) => Baseline.compareEntries(a, b));
    const fresh: Fresh<T>[] = [];

    for (const candidate of current) {
      const outside = new Set(
        candidate.keys.filter((key) => !accepted.has(key)),
      );

      if (outside.size > 0) {
        fresh.push({
          candidate,
          fresh: outside,
          grown: outside.size < new Set(candidate.keys).size,
        });
      }
    }

    return new Ranking(fresh, fixed);
  }
}
