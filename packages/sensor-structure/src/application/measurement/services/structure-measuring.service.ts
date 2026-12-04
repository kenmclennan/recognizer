import type {
  Digest,
  DuplicationSettings,
  FindingsRepository,
  PluginName,
  PolicyRule,
  PublishedLanguages,
  Repository,
  RepositoryRoot,
  Say,
  SourceFiles,
  Warning,
} from "@recognizer/core";
import { LanguageBehaviour } from "@recognizer/core";
import { ComplexityLimit } from "../../../domain/measurement/complexity/complexity-limit.value-object.js";
import { ComplexityScope } from "../../../domain/measurement/complexity/complexity-scope.value-object.js";
import type { GrammarRule } from "../../../domain/measurement/duplication/grammar-rule.port.js";
import type { Parsers } from "../../../domain/measurement/duplication/syntax.port.js";
import { ScannedCommit } from "../../../domain/measurement/scanned-commit.value-object.js";
import {
  type StructureResult,
  StructureSensing,
} from "../../../domain/measurement/structure/structure-sensing.value-object.js";
import type { StructureSettings } from "../../../domain/measurement/structure/structure-settings.value-object.js";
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
