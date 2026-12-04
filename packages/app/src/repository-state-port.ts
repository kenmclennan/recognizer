import type {
  HealthDisc,
  ModuleStanding,
  PluginResults,
  RepositoryState,
  SelectionStandings,
  TestsDigest,
} from "@recognizer/core";
import type { Refusal } from "./sensor-run";

export type RepositoryStateItem = {
  stream: string;
  state: RepositoryState;
};

export type ResultDocuments = {
  revision: number;
  plugins: Record<string, PluginResults>;
  documentOrder: string[];
  modules: Record<string, ModuleStanding>;
  folders: Record<string, HealthDisc>;
  selections: SelectionStandings;
  refusals: Record<string, Refusal>;
  lastRun: string | null;
};

export type RepositoryStatePort = {
  watch(handler: (item: RepositoryStateItem) => void): Promise<() => void>;
  readResults(tests?: TestsDigest): Promise<ResultDocuments>;
  clearResults(plugin: string): Promise<void>;
};
