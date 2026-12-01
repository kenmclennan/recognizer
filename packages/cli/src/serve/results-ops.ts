import {
  coreSentenceOf,
  type DocumentFreshness,
  documentFreshness,
  type Finding,
  type FindingsRepository,
  findingsDocumentOrderOf,
  type ModuleStanding,
  measuredFiles,
  moduleStandings,
  type PolicyRule,
  type Principle,
  Repository,
  type RepositoryState,
  reportedMs,
  type SelectionStandings,
  type SensorFindingsHeader,
  type SuiteStanding,
  scanHistory,
  selectionStandings,
  splitDocument,
  suiteStandings,
  visibleFindings,
} from "@recognizer/core";
import type { Io } from "../cli.js";
import { readOverlayText } from "../document-text.js";
import type { Overlay } from "../overlays.js";
import { readInputs } from "./inputs-ops.js";
import {
  type Refusal,
  readRunRecordFiles,
  refusalsOf,
  registeredNames,
} from "./refusals.js";

export interface PluginResults {
  findings: SensorFindingsHeader | null;
  overlay: Overlay | null;
  findingsProblem: string | null;
  overlayProblem: string | null;
  modifiedMs?: number | null;
  freshness: DocumentFreshness | null;
  measured: string[] | null;
  shown: Finding[] | null;
  hidden: Finding[] | null;
  visible: Finding[] | null;
  sentences: Record<string, string> | null;
  suites: SuiteStanding[] | null;
}

export interface ResultsAnswer {
  revision: number;
  plugins: Record<string, PluginResults>;
  documentOrder: string[];
  modules: Record<string, ModuleStanding>;
  selections: SelectionStandings;
  refusals: Record<string, Refusal>;
  lastRun: string | null;
}

function sentencesOf(
  visible: readonly Finding[],
  hidden: readonly Finding[],
): Record<string, string> {
  const sentences: Record<string, string> = {};

  for (const finding of [...visible, ...hidden]) {
    const sentence = coreSentenceOf(finding);

    if (sentence !== null) {
      sentences[finding.id] = sentence;
    }
  }

  return sentences;
}

export function readPluginResults(
  io: Io,
  findings: FindingsRepository,
  root: string,
  state: RepositoryState,
  structure: Repository = Repository.empty,
  tests: string | null = null,
  policy: readonly PolicyRule[] | null = null,
  published: readonly Principle[] = [],
): ResultsAnswer {
  const plugins: Record<string, PluginResults> = {};
  const entry = (name: string): PluginResults => {
    plugins[name] ??= {
      findings: null,
      overlay: null,
      findingsProblem: null,
      overlayProblem: null,
      ...(name === "structure" ? {} : { modifiedMs: reportedMs(state, name) }),
      freshness: null,
      measured: null,
      shown: null,
      hidden: null,
      visible: null,
      sentences: null,
      suites: null,
    };

    return plugins[name] as PluginResults;
  };

  const accepted = new Set(readInputs(io, root).baseline ?? []);

  for (const one of findings.readAll(root)) {
    const held = entry(one.name);

    if (one.status === "invalid") {
      held.findingsProblem = one.reason;
    } else {
      const { findings: _records, suites: _suites, ...header } = one.document;

      held.findings = header;

      held.freshness = documentFreshness(
        structure,
        {
          ...(one.document.inputs === undefined
            ? {}
            : { inputs: one.document.inputs }),
          ...(one.document.tests === undefined
            ? {}
            : { tests: one.document.tests }),
        },
        tests,
      );

      held.measured = measuredFiles(
        structure,
        policy,
        one.name,
        held.freshness,
      );

      const split = splitDocument(structure, one.document, tests);

      held.shown = split.shown;
      held.hidden = split.hidden;
      held.visible = visibleFindings(split.shown, accepted);
      held.sentences = sentencesOf(held.visible, split.hidden);
      held.suites = suiteStandings(one.document.suites);
    }
  }

  for (const one of findings.readOverlays(root)) {
    const held = entry(one.name);

    if (one.status === "invalid") {
      held.overlayProblem = one.reason;

      continue;
    }

    try {
      held.overlay = readOverlayText(one.text);
    } catch (error) {
      held.overlayProblem = (error as Error).message;
    }
  }

  const records = readRunRecordFiles(io, root);
  const documentOrder = findingsDocumentOrderOf({
    structureRan: state.analysis.status.status === "ran",
    names: Object.entries(plugins)
      .filter(([, one]) => one.findings !== null)
      .map(([name]) => name),
  });

  const moduleIds = structure.files.map((file) => file.path);
  const documents = documentOrder.flatMap((name) => {
    const one = plugins[name];

    return one?.findings != null && one.visible !== null
      ? [{ ...one.findings, findings: one.visible }]
      : [];
  });
  const modules = moduleStandings({
    modules: moduleIds,
    documents,
    measured: new Set(
      Object.values(plugins).flatMap((one) => one.measured ?? []),
    ),
    published,
  });

  return {
    revision: state.revision,
    plugins,
    documentOrder,
    modules,
    selections: selectionStandings({
      modules: moduleIds,
      standings: modules,
      visible: documents.map((document) => document.findings),
    }),
    refusals: refusalsOf(
      records.map(({ record }) => record),
      registeredNames(io, root),
      (name) => reportedMs(state, name),
    ),
    lastRun: scanHistory(records).lastRun,
  };
}

const PLUGIN_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function clearPlugin(
  findings: FindingsRepository,
  root: string,
  plugin: string,
): void {
  if (!PLUGIN_NAME.test(plugin)) {
    throw new Error(`${plugin} is not a plugin name`);
  }

  findings.remove(root, plugin);
}
