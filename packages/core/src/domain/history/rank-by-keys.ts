import { compareEntries, identityKey } from "./baseline.js";
import type { BaselineEntry } from "./baseline-repository.js";

export interface Keyed {
  keys: string[];
}

export interface Fresh<T> {
  candidate: T;
  fresh: Set<string>;
  grown: boolean;
}

export interface Ranking<T> {
  new: Fresh<T>[];
  fixed: BaselineEntry[];
}

export function rankByKeys<T extends Keyed>(
  current: T[],
  baseline: BaselineEntry[] | null,
): Ranking<T> {
  const accepted = new Set((baseline ?? []).map(identityKey));
  const present = new Set(current.flatMap((one) => one.keys));
  const fixed = (baseline ?? [])
    .filter((entry) => !present.has(identityKey(entry)))
    .sort(compareEntries);
  const fresh: Fresh<T>[] = [];

  for (const candidate of current) {
    const outside = new Set(candidate.keys.filter((key) => !accepted.has(key)));

    if (outside.size > 0) {
      fresh.push({
        candidate,
        fresh: outside,
        grown: outside.size < new Set(candidate.keys).size,
      });
    }
  }

  return { new: fresh, fixed };
}
