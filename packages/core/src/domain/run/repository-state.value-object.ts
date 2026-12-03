import type { SensorRowState } from "../sensing/sensor-row-state.value-object.js";
import type { DescriptionLines } from "./description-lines.value-object.js";
import type { EarlierFailure } from "./earlier-failure.value-object.js";
import type { PluginOutcome } from "./plugin-outcome.value-object.js";
import type { PublishedLimits } from "./published-limits.value-object.js";
import type { FreshnessView } from "./result-freshness.value-object.js";
import type { ResultsView } from "./result-set.entity.js";
import type { RunView } from "./run.entity.js";
import type { RunningWork } from "./running-work.value-object.js";
import type { SensorRegistryView } from "./sensor-registry.entity.js";
import type { StructureRowState } from "./structure-row-state.value-object.js";

export type { FreshnessView, ResultsView, RunView, SensorRegistryView };

export interface RepositoryState {
  readonly repository: string;
  readonly revision: number;
  readonly registry: SensorRegistryView;
  readonly run: RunView | null;
  readonly results: Record<string, ResultsView>;
  readonly freshness: Record<string, FreshnessView>;
  readonly unreadableReports: number;
  readonly inputsDigest: string;
  readonly planInputsDigest: string;
  readonly limits: PublishedLimits;
  readonly rows: Record<string, SensorRowState>;
  readonly unreadable: Record<string, string>;
  readonly outcomes: Record<string, PluginOutcome>;
  readonly earlierFailure: EarlierFailure | null;
  readonly structure: StructureRowState;
  readonly descriptions: DescriptionLines;
  readonly work: RunningWork;
}
