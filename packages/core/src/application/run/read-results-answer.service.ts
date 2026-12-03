import type { Finding } from "../../domain/finding.js";
import type { FindingsRepository } from "../../domain/findings-repository.js";
import {
  buildFreshness,
  type DocumentFreshness,
} from "../../domain/freshness.js";
import { Baseline } from "../../domain/history/baseline.entity.js";
import type { BaselineRepository } from "../../domain/history/baseline.repository.js";
import {
  folderStandings,
  type HealthDisc,
  type ModuleStanding,
  moduleStandings,
  type SelectionStandings,
  selectionStandings,
} from "../../domain/module-standing.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Principle } from "../../domain/principles.js";
import type { Overlay } from "../../domain/reported-overlay.js";
import type { Repository } from "../../domain/repository.js";
import { Estimate } from "../../domain/run/estimate.value-object.js";
import type { RepositoryState } from "../../domain/run/repository-state.value-object.js";
import {
  RunHistory,
  type SensorRefusal,
} from "../../domain/run/run-history.entity.js";
import type { RunLogRepository } from "../../domain/run/run-log.repository.js";
import { WorkingResult } from "../../domain/run/working-result.value-object.js";
import { MeasuredFiles } from "../../domain/sensing/measured-files.value-object.js";
import {
  type SuiteStanding,
  SuiteStandings,
} from "../../domain/sensing/suite-standing.value-object.js";
import type { SensorFindingsHeader } from "../../domain/sensor-findings.js";
import {
  type FindingAcceptance,
  SensorResult,
} from "../../domain/sensor-result.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import type { SensorsInEffect } from "../analysis/sensors-in-effect.js";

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
  baselines: BaselineRepository;
  catalog: SensorsInEffect;
}

export interface ResultsRequest {
  root: string;
  state: RepositoryState;
  structure: Repository;
  tests: string | null;
  policy: readonly PolicyRule[] | null;
  narrowedByPolicy: readonly string[];
  published: readonly Principle[];
}

export class ReadResultsAnswerService {
  constructor(private readonly ports: ReadResultsAnswerPorts) {}

  private registeredNames(): string[] {
    try {
      return this.ports.catalog.sensorsInEffect().map((one) => one.name);
    } catch {
      return [];
    }
  }

  answer(request: ResultsRequest): ResultsAnswer {
    const {
      root,
      state,
      structure,
      tests,
      policy,
      narrowedByPolicy,
      published,
    } = request;
    const plugins: Record<string, PluginResults> = {};
    const entry = (name: string): PluginResults => {
      plugins[name] ??= {
        findings: null,
        overlay: null,
        findingsProblem: null,
        overlayProblem: null,
        modifiedMs: WorkingResult.of(state).reportedMs(name),
        freshness: null,
        measured: null,
        shown: null,
        hidden: null,
        visible: null,
        suites: null,
      };

      return plugins[name] as PluginResults;
    };

    let accepted: FindingAcceptance;

    try {
      accepted = this.ports.baselines
        .load(RepositoryRoot.of(root))
        .acceptance();
    } catch {
      accepted = Baseline.accepting(new Set());
    }

    for (const one of this.ports.findings.readAll(root)) {
      const held = entry(one.name);

      if (one.status === "invalid") {
        held.findingsProblem = one.reason;
      } else {
        const { findings: _records, suites: _suites, ...header } = one.document;

        held.findings = header;

        const result = SensorResult.of(one.document);

        held.freshness = result.freshness(structure, tests);

        held.measured = new MeasuredFiles(structure, policy).of(
          held.freshness,
          narrowedByPolicy.includes(one.name),
        );

        const judge = buildFreshness(structure, tests);
        const split = result.split(judge);

        held.shown = split.shown;
        held.hidden = split.hidden;
        held.visible = result.visible(judge, accepted);
        held.suites = new SuiteStandings(one.document.suites).all();
      }
    }

    for (const one of this.ports.findings.readOverlays(root)) {
      const held = entry(one.name);

      if (one.status === "read") {
        held.overlay = one.overlay;
      } else {
        held.overlayProblem = one.reason;
      }
    }

    const records = this.ports.runLog.recent(RepositoryRoot.of(root));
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
        this.registeredNames(),
        (name) => WorkingResult.of(state).reportedMs(name),
      ),
      lastRun: Estimate.fromRecords(records).history.lastRun,
    };
  }
}
