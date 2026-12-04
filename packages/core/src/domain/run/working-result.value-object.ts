import type { SensorRowState } from "../sensing/sensor-row-state.value-object.js";
import type { FreshnessView } from "../sensing/staleness.value-object.js";
import type { DescriptionLines } from "./description-lines.value-object.js";
import type { EarlierFailure } from "./earlier-failure.value-object.js";
import type { PluginOutcome } from "./plugin-outcome.value-object.js";
import type { ResultEntryView, ResultsView } from "./result-set.entity.js";
import type { RunView } from "./run.entity.js";
import type { RunningWork } from "./running-work.value-object.js";
import type { SensorRegistryView } from "./sensor-registry.entity.js";
import type { StructureRowState } from "./structure-row-state.value-object.js";

export interface PublishedLimits {
  readonly longFunction: number;
  readonly cells: readonly {
    metric: string;
    direction: "above" | "below";
    value: number | null;
    tone: "amber" | "red";
  }[];
}

export interface RepositoryState {
  readonly repository: string;
  readonly revision: number;
  readonly registry: SensorRegistryView;
  readonly run: RunView | null;
  readonly results: Readonly<Record<string, ResultsView>>;
  readonly freshness: Readonly<Record<string, FreshnessView>>;
  readonly unreadableReports: number;
  readonly inputsDigest: string;
  readonly planInputsDigest: string;
  readonly limits: PublishedLimits | null;
  readonly rows: Readonly<Record<string, SensorRowState>>;
  readonly unreadable: Readonly<Record<string, string>>;
  readonly outcomes: Readonly<Record<string, PluginOutcome>>;
  readonly earlierFailure: EarlierFailure | null;
  readonly structure: StructureRowState;
  readonly descriptions: DescriptionLines;
  readonly work: RunningWork;
}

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
