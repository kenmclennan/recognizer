import { folderOf } from "../../domain/analysis/folder-of.js";
import { LanguageBehaviour } from "../../domain/analysis/language-behaviour.js";
import {
  narrowUnknownFiles,
  unknownFilesOf,
} from "../../domain/analysis/unknown-files.js";
import type { CouplingRow } from "../../domain/coupling-metrics.js";
import type { FindingsRepository } from "../../domain/findings-repository.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import {
  type PartlyChecked,
  partlyCheckedOf,
} from "../../domain/partly-checked.js";
import type { PolicyRepository } from "../../domain/policy-repository.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Repository } from "../../domain/repository.js";
import type { UnknownFiles } from "../../domain/unknown-files.js";
import {
  type BaselineEntry,
  type BaselineFlags,
  type BaselineReport,
  type BaselineRepository,
  identityOfViolationId,
  type Ranked,
  type ReportedViolation,
  settleBaseline,
} from "../history/settle-baseline.js";
import {
  type NotMeasured,
  readSensorResults,
  type SensorResults,
  type SensorStatus,
  type UnmeasuredPartNote,
} from "../sensing/read-sensor-results.js";
import type { Say } from "../shared/ports/process.js";
import type { RepositoryFiles } from "../shared/ports/repository-files.js";
import {
  candidatesOf,
  type ReportedWarning,
  violationOf,
  warningsOf,
} from "./check-findings.js";
import type { Analysis } from "./ports/analysis.js";
import type { Digest } from "./ports/digest.js";
import type { PublishedLanguages } from "./ports/published-languages.js";
import type { SourceFiles } from "./ports/source-files.js";
import type { TestReports } from "./ports/test-reports.js";
import type { SensorsInEffect } from "./sensors-in-effect.js";

export type CheckAnalysis = Analysis;

export interface CheckPorts {
  analysis: Analysis;
  catalog: SensorsInEffect;
  findings: FindingsRepository;
  policy: PolicyRepository;
  baselines: BaselineRepository;
  source: SourceFiles;
  repositoryFiles: RepositoryFiles;
  digest: Digest;
  testReports: TestReports;
  languages: PublishedLanguages;
}

export interface CheckRequest {
  root: string;
  policyFile: string | null;
  baselinePath: string;
  flags: BaselineFlags;
  named: string[];
}

export interface CheckReport {
  ranked: Ranked | null;
  baseline: BaselineReport | null;
  warnings: ReportedWarning[];
  metrics: CouplingRow[] | null;
  folderMetrics: CouplingRow[] | null;
  measured: boolean;
  notMeasured: NotMeasured[];
  unmeasuredParts: UnmeasuredPartNote[];
  sensors: SensorStatus[];
  unknownFiles: UnknownFiles | null;
  partlyChecked: PartlyChecked[];
  exit: 0 | 1;
}

export function refuseBadBaselineFlags(
  flags: BaselineFlags,
  policyGiven: boolean,
): void {
  if (
    !policyGiven &&
    (flags.baseline !== undefined || flags.update || flags.init)
  ) {
    throw new InvalidRequest([
      "--baseline, --update-baseline and --init-baseline need --policy",
    ]);
  }

  if (flags.update && flags.init) {
    throw new InvalidRequest([
      "--update-baseline and --init-baseline cannot be used together",
    ]);
  }
}

export function refuseBadCheckRequest(request: CheckRequest): void {
  refuseBadBaselineFlags(request.flags, request.policyFile !== null);

  if (
    request.named.length > 0 &&
    (request.flags.update || request.flags.init)
  ) {
    throw new InvalidRequest([
      "--update-baseline and --init-baseline check the whole repository and take no file",
    ]);
  }
}

const REASON: Record<string, string> = { ran: "out of date", stale: "stale" };

function refuseInitWithHiddenFindings(sensors: SensorStatus[]): void {
  const hidden = sensors.filter(
    (one) =>
      one.status === "stale" ||
      one.status === "failed" ||
      (one.out_of_date ?? 0) > 0,
  );

  if (hidden.length === 0) {
    return;
  }

  const names = hidden.map((one) => one.name);

  throw new InvalidRequest([
    ...hidden.map(
      (one) =>
        `--init-baseline refused: ${one.name} has ${REASON[one.status] ?? "invalid"} results`,
    ),
    `rerun them with recognizer scan --sense ${names.join(",")}, then run --init-baseline again`,
  ]);
}

function violationModules(value: ReportedViolation): string[] {
  if (value.type === "violation") {
    const { violation } = value.value;

    return [violation.file, ...violation.dependencies.map((one) => one.to)];
  }

  return [
    ...value.value.files,
    ...(value.value.dependencies ?? []).flatMap((edge) => [edge.from, edge.to]),
  ];
}

function warningModules(warning: ReportedWarning): string[] {
  return [...warning.value.files];
}

function entryModules(entry: BaselineEntry): string[] {
  const identity = "id" in entry ? identityOfViolationId(entry.id) : entry;

  return identity === null ? [] : [identity.from, identity.to];
}

function touches(modules: Set<string>, names: string[]): boolean {
  return names.some((name) => modules.has(name));
}

export interface CheckReportRequest {
  policy: readonly PolicyRule[] | null;
  baselinePath: string | null;
  flags: BaselineFlags;
  named: string[];
  rankWithoutPolicy: boolean;
}

export interface CheckReportPorts {
  baselines: BaselineRepository;
  languages: PublishedLanguages;
}

export function reportOver(
  ports: CheckReportPorts,
  request: CheckReportRequest,
  repository: Repository,
  results: SensorResults,
  extra: { failed: boolean },
): CheckReport {
  const { policy, flags, named } = request;
  const listed = new Set(named);
  const narrowed = named.length > 0;
  const rules = ports.languages.rules();
  const allWarnings = warningsOf(results.documents);
  const warnings = narrowed
    ? allWarnings.filter((warning) => touches(listed, warningModules(warning)))
    : allWarnings;
  const { modules, folders } = results.coupling;
  const metrics =
    narrowed && modules !== null
      ? modules.filter((metric) => listed.has(metric.id))
      : modules;
  const folderMetrics =
    narrowed && folders !== null
      ? folders.filter((row) => named.some((id) => folderOf(id) === row.id))
      : folders;
  const everything = unknownFilesOf(repository, new LanguageBehaviour(rules));
  const unknownFiles = narrowed
    ? narrowUnknownFiles(everything, repository, listed)
    : everything;
  const partlyChecked = narrowed
    ? partlyCheckedOf(repository, rules, listed)
    : partlyCheckedOf(repository, rules);
  const candidates = candidatesOf(results.documents);
  const failed =
    extra.failed || results.sensors.some((one) => one.status === "failed");
  const exit = (fresh: number): 0 | 1 => (failed ? 1 : fresh > 0 ? 1 : 0);
  const shared = {
    warnings,
    metrics: results.measured ? metrics : null,
    folderMetrics: results.measured ? folderMetrics : null,
    measured: results.measured,
    notMeasured: results.notMeasured,
    unmeasuredParts: results.unmeasuredParts,
    sensors: results.sensors,
    unknownFiles,
    partlyChecked,
  };

  if (
    policy === null &&
    (request.rankWithoutPolicy ? candidates.length === 0 : true)
  ) {
    return { ranked: null, baseline: null, ...shared, exit: exit(0) };
  }

  if (request.baselinePath === null) {
    throw new InvalidRequest(["a policy needs a baseline path"]);
  }

  const settled = settleBaseline(
    ports.baselines,
    flags,
    request.baselinePath,
    candidates,
    results.hiddenKeys,
  );
  const ranked: Ranked = narrowed
    ? {
        violations: settled.result.violations.filter((one) =>
          touches(listed, violationModules(one)),
        ),
        new: settled.result.new.filter((one) =>
          touches(listed, violationModules(one)),
        ),
        fixed: settled.result.fixed.filter((one) =>
          touches(listed, entryModules(one)),
        ),
      }
    : settled.result;

  return {
    ranked,
    baseline: settled.report,
    ...shared,
    exit: exit(ranked.new.length),
  };
}

export function checkRepository(
  ports: CheckPorts,
  say: Say,
  request: CheckRequest,
  repository: Repository,
): CheckReport {
  const { root, policyFile, flags, named } = request;
  const known = new Set(repository.files.map((file) => file.path));
  const unknown = named.filter((id) => !known.has(id));

  if (unknown.length > 0) {
    throw new InvalidRequest(unknown.map((id) => `no such file: ${id}`));
  }

  const policy = policyFile === null ? null : ports.policy.rulesAt(policyFile);

  if (policyFile !== null) {
    ports.analysis.reportPolicyProblems(
      root,
      repository,
      policy,
      say,
      policyFile,
    );
  }

  const results = readSensorResults(ports, say, root, repository);

  if (flags.init) {
    refuseInitWithHiddenFindings(results.sensors);
  }

  return reportOver(
    ports,
    {
      policy,
      baselinePath: request.baselinePath,
      flags,
      named,
      rankWithoutPolicy: true,
    },
    repository,
    results,
    { failed: false },
  );
}
