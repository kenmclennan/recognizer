import type { Finding } from "../../domain/finding.js";
import type { FindingsRepository } from "../../domain/findings-repository.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Principle } from "../../domain/principles.js";
import type { Overlay } from "../../domain/reported-overlay.js";
import type { Repository } from "../../domain/repository.js";
import { scanHistory } from "../../domain/run/estimate.js";
import type { RepositoryState } from "../../domain/run/repository-state.js";
import {
  RunHistory,
  type SensorRefusal,
} from "../../domain/run/run-history.js";
import { reportedMs } from "../../domain/run/working-result.js";
import type { RunLogRepository } from "../../domain/run-log-repository.js";
import type { SensorFindingsHeader } from "../../domain/sensor-findings.js";
import type { SensorsInEffect } from "../analysis/sensors-in-effect.js";
import {
  type AcceptedBaselinePorts,
  acceptedBaseline,
} from "../history/accepted-baseline.js";
import { visibleFindings } from "../history/visible-findings.js";
import {
  type DocumentFreshness,
  documentFreshness,
  splitDocument,
} from "../sensing/freshness.js";
import { measuredFiles } from "../sensing/measured-files.js";
import {
  folderStandings,
  type HealthDisc,
  type ModuleStanding,
  moduleStandings,
} from "../sensing/module-standing.js";
import {
  type SelectionStandings,
  selectionStandings,
} from "../sensing/selection-standing.js";
import { type SuiteStanding, suiteStandings } from "../sensing/suite-state.js";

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
  suites: SuiteStanding[] | null;
}

export interface ResultsAnswer {
  revision: number;
  plugins: Record<string, PluginResults>;
  documentOrder: string[];
  modules: Record<string, ModuleStanding>;
  folders: Record<string, HealthDisc>;
  selections: SelectionStandings;
  refusals: Record<string, SensorRefusal>;
  lastRun: string | null;
}

export interface ReadResultsAnswerPorts {
  findings: Pick<FindingsRepository, "readAll" | "readOverlays">;
  runLog: Pick<RunLogRepository, "recent">;
  baselines: AcceptedBaselinePorts;
  catalog: SensorsInEffect;
}

export interface ResultsRequest {
  root: string;
  baselinePath: string;
  state: RepositoryState;
  structure: Repository;
  tests: string | null;
  policy: readonly PolicyRule[] | null;
  published: readonly Principle[];
}

function registeredNames(catalog: SensorsInEffect): string[] {
  try {
    return catalog.sensorsInEffect().map((one) => one.name);
  } catch {
    return [];
  }
}

export function readResultsAnswer(
  ports: ReadResultsAnswerPorts,
  request: ResultsRequest,
): ResultsAnswer {
  const { root, state, structure, tests, policy, published } = request;
  const plugins: Record<string, PluginResults> = {};
  const entry = (name: string): PluginResults => {
    plugins[name] ??= {
      findings: null,
      overlay: null,
      findingsProblem: null,
      overlayProblem: null,
      modifiedMs: reportedMs(state, name),
      freshness: null,
      measured: null,
      shown: null,
      hidden: null,
      visible: null,
      suites: null,
    };

    return plugins[name] as PluginResults;
  };

  const accepted = acceptedBaseline(ports.baselines, request.baselinePath);

  for (const one of ports.findings.readAll(root)) {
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
      held.suites = suiteStandings(one.document.suites);
    }
  }

  for (const one of ports.findings.readOverlays(root)) {
    const held = entry(one.name);

    if (one.status === "read") {
      held.overlay = one.overlay;
    } else {
      held.overlayProblem = one.reason;
    }
  }

  const records = ports.runLog.recent(root);
  const documentOrder = Object.entries(plugins)
    .filter(([, one]) => one.findings !== null)
    .map(([name]) => name);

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
    folders: folderStandings({ modules: moduleIds, standings: modules }),
    selections: selectionStandings({
      modules: moduleIds,
      standings: modules,
      visible: documents.map((document) => document.findings),
    }),
    refusals: new RunHistory(records.map(({ record }) => record)).refusals(
      registeredNames(ports.catalog),
      (name) => reportedMs(state, name),
    ),
    lastRun: scanHistory(records).lastRun,
  };
}
