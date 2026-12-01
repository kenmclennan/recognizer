import {
  coreSentenceOf,
  emptySelectionStandings,
  type Finding,
  findingsDocumentOrderOf,
  type HealthDisc,
  type ModuleStanding,
  type RepositoryState,
  type SelectionStandings,
} from "@recognizer/core";
import type {
  PluginResults,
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
  sentences: null,
  measured: null,
  suites: null,
};

function sentencesOf(results: PluginResults): Record<string, string> | null {
  if (results.sentences !== null) {
    return results.sentences;
  }

  if (results.shown === null && results.hidden === null) {
    return null;
  }

  const sentences: Record<string, string> = {};

  for (const finding of [
    ...(results.shown ?? []),
    ...(results.hidden ?? []),
  ] as Finding[]) {
    const sentence = coreSentenceOf(finding);

    if (sentence !== null) {
      sentences[finding.id] = sentence;
    }
  }

  return sentences;
}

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
      const plugins = Object.fromEntries(
        [...texts].map(([name, one]) => [
          name,
          { ...one, sentences: sentencesOf(one) },
        ]),
      );

      return {
        revision: latest?.revision ?? 0,
        plugins,
        documentOrder: findingsDocumentOrderOf({
          structureRan: latest?.analysis.status.status === "ran",
          names: Object.entries(plugins)
            .filter(([, one]) => one.findings !== null)
            .map(([name]) => name),
        }),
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
