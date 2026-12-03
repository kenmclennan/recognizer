import type { Analysis } from "../../../domain/analysis/analysis.port.js";
import {
  CheckedFindings,
  type ReportedWarning,
} from "../../../domain/analysis/checked-findings.value-object.js";
import { LanguageBehaviour } from "../../../domain/analysis/language-behaviour.value-object.js";
import { ModuleFolder } from "../../../domain/analysis/module-folder.value-object.js";
import type { PublishedLanguages } from "../../../domain/analysis/published-languages.port.js";
import { UnknownLanguageFiles } from "../../../domain/analysis/unknown-language-files.value-object.js";
import type { PolicyRepository } from "../../../domain/configuration/policy.repository.js";
import { PolicyPath } from "../../../domain/configuration/policy-path.value-object.js";
import type { BaselineRepository } from "../../../domain/history/baseline.repository.js";
import type { Ranked } from "../../../domain/history/ranked.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { PartlyCheckedFiles } from "../../../domain/plugins/partly-checked.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type {
  SensorResults,
  SensorStatus,
} from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import type { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { Say } from "../../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  CheckReport,
  CheckReportRequest,
  CheckRepository,
  CheckRequest,
  SensorResultsReading,
} from "./check-repository.port.js";

export interface CheckRepositoryPorts {
  analysis: Pick<Analysis, "reportPolicyProblems">;
  policy: Pick<PolicyRepository, "rulesAt">;
  languages: PublishedLanguages;
  results: SensorResultsReading;
  baselines: Pick<BaselineRepository, "load" | "save">;
  builtInSensor: PluginName;
}

export class CheckRepositoryUseCase implements CheckRepository {
  private static readonly REASON: Record<string, string> = {
    ran: "out of date",
    stale: "stale",
  };

  constructor(private readonly ports: CheckRepositoryPorts) {}

  check(say: Say, request: CheckRequest, repository: Repository): CheckReport {
    const { root, policyFile, flags, named } = request;
    const known = new Set(repository.files.map((file) => file.path));
    const unknown = named.filter((id) => !known.has(id));

    if (unknown.length > 0) {
      throw new InvalidRequest(unknown.map((id) => `no such file: ${id}`));
    }

    const policy =
      policyFile === null
        ? null
        : this.ports.policy.rulesAt(PolicyPath.of(policyFile));

    if (policyFile !== null) {
      this.ports.analysis.reportPolicyProblems(
        RepositoryRoot.of(root),
        repository,
        policy,
        say,
        policyFile,
      );
    }

    const results = this.ports.results.read(say, root, repository);

    if (flags.init) {
      this.refuseInitWithHiddenFindings(results.sensors);
    }

    return this.report(
      {
        policy,
        baselineRoot: RepositoryRoot.of(root),
        flags,
        named,
        rankWithoutPolicy: true,
      },
      repository,
      results,
      { failed: false },
    );
  }

  report(
    request: CheckReportRequest,
    repository: Repository,
    results: SensorResults,
    extra: { failed: boolean },
  ): CheckReport {
    const { policy, flags, named } = request;
    const listed = new Set(named);
    const narrowed = named.length > 0;
    const rules = this.ports.languages.rules();
    const reported = new CheckedFindings(
      this.ports.builtInSensor,
      results.documents,
    );
    const allWarnings = reported.warnings();
    const warnings = narrowed
      ? allWarnings.filter((warning) => this.touches(listed, warning))
      : allWarnings;
    const { modules, folders } = results.coupling;
    const metrics =
      narrowed && modules !== null
        ? modules.filter((metric) => listed.has(metric.id))
        : modules;
    const folderMetrics =
      narrowed && folders !== null
        ? folders.filter((row) =>
            named.some((id) => ModuleFolder.of(id).id === row.id),
          )
        : folders;
    const unknown = UnknownLanguageFiles.in(
      repository,
      new LanguageBehaviour(rules),
    );
    const unknownFiles = narrowed
      ? unknown.narrowedTo(listed)
      : unknown.files();
    const partlyChecked = narrowed
      ? new PartlyCheckedFiles(repository, rules, listed).entries()
      : new PartlyCheckedFiles(repository, rules).entries();
    const candidates = reported.candidates();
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

    if (request.baselineRoot === null) {
      throw new InvalidRequest(["a policy needs a baseline path"]);
    }

    const settled = this.ports.baselines
      .load(request.baselineRoot)
      .settle(flags, candidates, results.hiddenKeys);

    if (settled.changed !== null) {
      this.ports.baselines.save(request.baselineRoot, settled.changed);
    }

    const ranked: Ranked = narrowed
      ? settled.result.narrowedTo(listed)
      : settled.result;

    return {
      ranked,
      baseline: settled.report,
      ...shared,
      exit: exit(ranked.new.length),
    };
  }

  private refuseInitWithHiddenFindings(sensors: readonly SensorStatus[]): void {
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
          `--init-baseline refused: ${one.name} has ${CheckRepositoryUseCase.REASON[one.status] ?? "invalid"} results`,
      ),
      `rerun them with recognizer scan --sense ${names.join(",")}, then run --init-baseline again`,
    ]);
  }

  private touches(modules: Set<string>, warning: ReportedWarning): boolean {
    return [...warning.value.files].some((name) => modules.has(name));
  }
}
