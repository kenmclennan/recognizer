import type { SensorRowState } from "../sensing/sensor-row-state.value-object.js";
import type { DescriptionLines } from "./description-lines.js";
import type { EarlierFailure } from "./earlier-failure.js";
import type { PluginOutcome } from "./plugin-outcome.js";
import type { PublishedLimits } from "./published-limits.js";
import type { FreshnessView } from "./result-freshness.js";
import type { ResultsView } from "./result-set.js";
import type { RunView } from "./run.js";
import type { RunningWork } from "./running-work.js";
import type { SensorRegistryView } from "./sensor-registry.js";
import type { StructureRowState } from "./structure-row-state.js";

export type { FreshnessView, ResultsView, RunView, SensorRegistryView };

export interface RepositoryState {
  repository: string;
  revision: number;
  registry: SensorRegistryView;
  run: RunView | null;
  results: Record<string, ResultsView>;
  freshness: Record<string, FreshnessView>;
  unreadableReports: number;
  inputsDigest: string;
  planInputsDigest: string;
  limits: PublishedLimits;
  rows: Record<string, SensorRowState>;
  unreadable: Record<string, string>;
  outcomes: Record<string, PluginOutcome>;
  earlierFailure: EarlierFailure | null;
  structure: StructureRowState;
  descriptions: DescriptionLines;
  work: RunningWork;
}
