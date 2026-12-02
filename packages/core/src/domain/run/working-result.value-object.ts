import type { RepositoryState } from "./repository-state.value-object.js";
import type { ResultEntryView } from "./result-set.entity.js";

export class WorkingResult {
  private constructor(private readonly state: RepositoryState) {}

  static of(state: RepositoryState): WorkingResult {
    return new WorkingResult(state);
  }

  entry(name: string): ResultEntryView | null {
    const entries = this.state.results[name]?.results ?? [];

    return entries.find((entry) => entry.modified) ?? entries[0] ?? null;
  }

  reportedMs(name: string): number | null {
    const at = this.entry(name)?.reportedAt ?? null;

    if (at === null) {
      return null;
    }

    const ms = Date.parse(at);

    return Number.isNaN(ms) ? null : ms;
  }
}
