import {
  emptySelectionStandings,
  type HealthDisc,
  type ModuleStanding,
  type PluginResults,
  type RepositoryState,
  type SelectionStandings,
} from "@recognizer/core";
import type {
  RepositoryStateItem,
  RepositoryStatePort,
  ResultDocuments,
} from "./repository-state-port";

export type FakeRepositoryState = RepositoryStatePort & {
  publish(state: RepositoryState, stream?: string): void;
  setResults(plugin: string, texts: Partial<PluginResults>): void;
  setStandings(modules: Record<string, ModuleStanding>): void;
  setFolders(folders: Record<string, HealthDisc>): void;
  setSelections(selections: SelectionStandings): void;
  readonly cleared: string[];
  readonly watching: number;
};

const NO_RESULTS: PluginResults = {
  findings: null,
  overlay: null,
  findingsProblem: null,
  overlayProblem: null,
  freshness: null,
  shown: null,
  hidden: null,
  visible: null,
  measured: null,
  suites: null,
};

export function fakeRepositoryState(
  initial: RepositoryState | null = null,
): FakeRepositoryState {
  const handlers = new Set<(item: RepositoryStateItem) => void>();
  const texts = new Map<string, PluginResults>();
  const cleared: string[] = [];
  let standings: Record<string, ModuleStanding> = {};
  let folders: Record<string, HealthDisc> = {};
  let selections: SelectionStandings = emptySelectionStandings();
  let latest = initial;

  return {
    cleared,
    get watching() {
      return handlers.size;
    },
    publish(state, stream = "r1") {
      latest = state;

      for (const handler of handlers) {
        handler({ stream, state });
      }
    },
    setResults(plugin, partial) {
      texts.set(plugin, { ...(texts.get(plugin) ?? NO_RESULTS), ...partial });
    },
    setStandings(modules) {
      standings = modules;
    },

    setFolders(next) {
      folders = next;
    },
    setSelections(next) {
      selections = next;
    },
    async watch(handler) {
      handlers.add(handler);

      if (latest !== null) {
        handler({ stream: "r1", state: latest });
      }

      return () => {
        handlers.delete(handler);
      };
    },
    async readResults(): Promise<ResultDocuments> {
      const plugins = Object.fromEntries(texts);

      return {
        revision: latest?.revision ?? 0,
        plugins,
        documentOrder: Object.entries(plugins)
          .filter(([, one]) => one.findings !== null)
          .map(([name]) => name),
        modules: standings,
        folders,
        selections,
        refusals: {},
        lastRun: null,
      };
    },
    async clearResults(plugin) {
      cleared.push(plugin);
      texts.delete(plugin);
    },
  };
}
