import type { Finding } from "../../../domain/analysis/finding.entity.js";
import type {
  HealthDisc,
  ModuleStanding,
  SelectionStandings,
} from "../../../domain/analysis/module-standing.value-object.js";
import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type { Overlay } from "../../../domain/analysis/reported-overlay.value-object.js";
import type { TestsDigest } from "../../../domain/analysis/tests-digest.value-object.js";
import type { Principle } from "../../../domain/principles.js";
import type { Repository } from "../../../domain/repository.js";
import type { SensorRefusal } from "../../../domain/run/run-history.entity.js";
import type { RepositoryState } from "../../../domain/run/working-result.value-object.js";
import type { SensorFindingsHeader } from "../../../domain/sensing/recorded-run.value-object.js";
import type { DocumentFreshness } from "../../../domain/sensing/staleness.value-object.js";
import type { SuiteStanding } from "../../../domain/sensing/suite-standing.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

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
  baselineProblem: string | null;
}

export interface ResultsRequest {
  root: RepositoryRoot;
  state: RepositoryState;
  structure: Repository;
  tests: TestsDigest;
  policy: readonly PolicyRule[] | null;
  narrowedByPolicy: readonly string[];
  published: readonly Principle[];
}

export interface ReadResultsAnswer {
  answer(request: ResultsRequest): ResultsAnswer;
}
