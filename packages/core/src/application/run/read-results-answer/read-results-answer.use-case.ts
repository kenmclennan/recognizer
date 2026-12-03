import type { Finding } from "../../../domain/analysis/finding.entity.js";
import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import {
  type DocumentFreshness,
  Freshness,
} from "../../../domain/analysis/freshness.value-object.js";
import {
  FolderStandings,
  type HealthDisc,
  type ModuleStanding,
  ModuleStandings,
  type SelectionStandings,
  SelectionTally,
} from "../../../domain/analysis/module-standing.value-object.js";
import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type { Overlay } from "../../../domain/analysis/reported-overlay.value-object.js";
import {
  type FindingAcceptance,
  SensorResult,
} from "../../../domain/analysis/sensor-result.value-object.js";
import { Baseline } from "../../../domain/history/baseline.entity.js";
import type { BaselineRepository } from "../../../domain/history/baseline.repository.js";
import type { Principle } from "../../../domain/principles.js";
import type { Repository } from "../../../domain/repository.js";
import { Estimate } from "../../../domain/run/estimate.value-object.js";
import type { RepositoryState } from "../../../domain/run/repository-state.value-object.js";
import {
  RunHistory,
  type SensorRefusal,
} from "../../../domain/run/run-history.entity.js";
import type { RunLogRepository } from "../../../domain/run/run-log.repository.js";
import { WorkingResult } from "../../../domain/run/working-result.value-object.js";
import { MeasuredFiles } from "../../../domain/sensing/measured-files.value-object.js";
import type { SensorCatalog } from "../../../domain/sensing/sensor-catalog.port.js";
import type { SensorFindingsHeader } from "../../../domain/sensing/sensor-findings.value-object.js";
import {
  type SuiteStanding,
  SuiteStandings,
} from "../../../domain/sensing/suite-standing.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  PluginResults,
  ReadResultsAnswer,
  ResultsAnswer,
  ResultsRequest,
} from "./read-results-answer.port.js";

export interface ReadResultsAnswerPorts {
  findings: Pick<FindingsRepository, "readAll" | "readOverlays">;
  runLog: Pick<RunLogRepository, "recent">;
  baselines: BaselineRepository;
  catalog: Pick<SensorCatalog, "sensorsInEffect">;
}

export class ReadResultsAnswerUseCase implements ReadResultsAnswer {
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

    for (const one of this.ports.findings.readAll(RepositoryRoot.of(root))) {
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

        const judge = new Freshness(structure, tests);
        const split = result.split(judge);

        held.shown = split.shown;
        held.hidden = split.hidden;
        held.visible = result.visible(judge, accepted);
        held.suites = new SuiteStandings(one.document.suites).all();
      }
    }

    for (const one of this.ports.findings.readOverlays(
      RepositoryRoot.of(root),
    )) {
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
    const modules = new ModuleStandings({
      modules: moduleIds,
      documents,
      measured: new Set(
        Object.values(plugins).flatMap((one) => one.measured ?? []),
      ),
      published,
    }).byModule();

    return {
      revision: state.revision,
      plugins,
      documentOrder,
      modules,
      folders: new FolderStandings({
        modules: moduleIds,
        standings: modules,
      }).byFolder(),
      selections: new SelectionTally({
        modules: moduleIds,
        standings: modules,
        visible: documents.map((document) => document.findings),
      }).standings(),
      refusals: new RunHistory(records.map(({ record }) => record)).refusals(
        this.registeredNames(),
        (name) => WorkingResult.of(state).reportedMs(name),
      ),
      lastRun: Estimate.fromRecords(records).history.lastRun,
    };
  }
}
