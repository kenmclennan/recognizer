import { ComplexityLimit } from "../../../domain/analysis/complexity/complexity-limit.value-object.js";
import { ComplexityScope } from "../../../domain/analysis/complexity/complexity-scope.value-object.js";
import type { Digest } from "../../../domain/analysis/digest.port.js";
import type { GrammarRule } from "../../../domain/analysis/duplication/grammar-rule.value-object.js";
import type { Parsers } from "../../../domain/analysis/duplication/syntax.port.js";
import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import { LanguageBehaviour } from "../../../domain/analysis/language-behaviour.value-object.js";
import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type { PublishedLanguages } from "../../../domain/analysis/published-languages.port.js";
import { ScannedCommit } from "../../../domain/analysis/scanned-commit.value-object.js";
import type { SourceFiles } from "../../../domain/analysis/source-files.port.js";
import {
  type StructureResult,
  StructureSensing,
} from "../../../domain/analysis/structure/structure-sensing.value-object.js";
import type { Warning } from "../../../domain/analysis/warning.entity.js";
import type { DuplicationSettings } from "../../../domain/duplication-settings.js";
import type { Repository } from "../../../domain/repository.js";
import type { PluginName } from "../../../domain/shared/plugin-name.value-object.js";
import type { Say } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { StructureSettings } from "../../../domain/structure-settings.js";
import type { DuplicationMeasuringService } from "./duplication-measuring.service.js";

export interface StructureMeasuringPorts {
  readonly findings: Pick<
    FindingsRepository,
    "readUnitCache" | "writeUnitCache"
  >;
  readonly source: SourceFiles;
  readonly digest: Digest;
  readonly languages: PublishedLanguages;
}

export interface StructureAnalysisInput {
  readonly say: Say;
  readonly root: RepositoryRoot;
  readonly repository: Repository;
  readonly policy: readonly PolicyRule[] | null;
  readonly settings: StructureSettings;
  readonly parsers: Parsers | null;
  readonly rules: readonly GrammarRule[];
  readonly sensor: PluginName;
}

export interface StructureMeasurement {
  readonly sensed: StructureResult;
  readonly commit: string | null;
  readonly modified: boolean;
  readonly complexityValues: Record<string, number> | null;
  readonly duplicationWarnings: Warning[] | null;
  readonly error: string | null;
}

export class StructureMeasuringService {
  constructor(
    private readonly ports: StructureMeasuringPorts,
    private readonly duplication: DuplicationMeasuringService,
  ) {}

  measure(
    input: StructureAnalysisInput & { readonly parsers: Parsers },
  ): StructureMeasurement {
    const { say, root, repository, policy, settings, parsers, rules } = input;
    const behaviour = new LanguageBehaviour(this.ports.languages.rules());
    const { commit, modified } = new ScannedCommit(repository);
    const errors: string[] = [];
    let complexityValues: Record<string, number> | null = null;

    const attempt = (
      label: string,
      wanted: boolean,
      measure: () => Warning[],
    ): Warning[] | null => {
      if (!wanted) {
        return null;
      }

      try {
        return measure();
      } catch (error) {
        errors.push(`${label}: ${(error as Error).message}`);

        return null;
      }
    };

    const duplicationWarnings = attempt(
      "duplication",
      settings.duplication !== false,
      () =>
        this.duplication.measure(
          { say, parsers, rules },
          root,
          repository,
          settings.duplication as DuplicationSettings,
          true,
        ),
    );

    const complexity = attempt(
      "complexity",
      settings.warnings.complexity,
      () => {
        const measured = new ComplexityScope(
          repository,
          policy,
          rules,
          behaviour,
        ).measure(
          this.ports.source,
          root,
          say,
          parsers,
          new ComplexityLimit(settings),
        );

        complexityValues = measured.values;

        return [...measured.warnings];
      },
    );

    const sensed = new StructureSensing(
      repository,
      policy,
      settings,
      behaviour,
    ).sense(
      { sensor: input.sensor, commit: commit ?? "", modified },
      { duplication: duplicationWarnings, complexity },
    );

    return {
      sensed,
      commit,
      modified,
      complexityValues,
      duplicationWarnings,
      error: errors.length > 0 ? errors.join("; ") : null,
    };
  }
}
