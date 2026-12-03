import { ComplexityLimit } from "../../domain/analysis/complexity/complexity-limit.value-object.js";
import { ComplexityScope } from "../../domain/analysis/complexity/complexity-scope.value-object.js";
import type { Digest } from "../../domain/analysis/digest.port.js";
import { FindingsCarry } from "../../domain/analysis/duplication/findings-carry.value-object.js";
import type { GrammarRule } from "../../domain/analysis/duplication/grammar-rule.value-object.js";
import type { FindingsRepository } from "../../domain/analysis/findings.repository.js";
import { LanguageBehaviour } from "../../domain/analysis/language-behaviour.value-object.js";
import type { PolicyRule } from "../../domain/analysis/policy-rule.value-object.js";
import type { PublishedLanguages } from "../../domain/analysis/published-languages.port.js";
import { ScannedCommit } from "../../domain/analysis/scanned-commit.value-object.js";
import type { SourceFiles } from "../../domain/analysis/source-files.port.js";
import type { Warning } from "../../domain/analysis/warning.entity.js";
import type { DuplicationSettings } from "../../domain/duplication-settings.js";
import type { Repository } from "../../domain/repository.js";
import type { Say } from "../../domain/shared/process.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import type { StructureSettings } from "../../domain/structure-settings.js";
import { functionLengths } from "./long-function-findings.js";
import type { Parsers } from "./ports/parsing.js";
import { type StructureResult, senseStructure } from "./sense-structure.js";
import {
  DuplicationMeasuringService,
  type MeasurePorts,
} from "./services/duplication-measuring.service.js";

export interface StructureAnalysisPorts {
  findings: FindingsRepository;
  source: SourceFiles;
  digest: Digest;
  languages: PublishedLanguages;
}

export interface StructureAnalysisInput {
  say: Say;
  root: string;
  repository: Repository;
  policy: readonly PolicyRule[] | null;
  settings: StructureSettings;
  parsers: Parsers | null;
  rules: readonly GrammarRule[];
}

export interface StructureRun {
  sensed: StructureResult;
  commit: string | null;
  error: string | null;
}

export interface StructureMeasurement {
  sensed: StructureResult;
  commit: string | null;
  modified: boolean;
  complexityValues: Record<string, number> | null;
  duplicationWarnings: Warning[] | null;
  error: string | null;
}

export function measureStructure(
  ports: Omit<StructureAnalysisPorts, "findings"> & {
    findings: Pick<FindingsRepository, "readUnitCache" | "writeUnitCache">;
  },
  input: Omit<StructureAnalysisInput, "parsers"> & { parsers: Parsers },
): StructureMeasurement {
  const { say, root, repository, policy, settings, parsers, rules } = input;
  const measuring: MeasurePorts = ports;
  const behaviour = new LanguageBehaviour(ports.languages.rules());
  const { commit, modified } = new ScannedCommit(repository);
  const context = { commit: commit ?? "", modified };
  const errors: string[] = [];
  let complexityValues: Record<string, number> | null = null;

  const attempt = (
    label: string,
    wanted: boolean,
    measure: (loaded: Parsers) => Warning[],
  ): Warning[] | null => {
    if (!wanted) {
      return null;
    }

    try {
      return measure(parsers);
    } catch (error) {
      errors.push(`${label}: ${(error as Error).message}`);

      return null;
    }
  };

  const duplicationWarnings = attempt(
    "duplication",
    settings.duplication !== false,
    (loaded) =>
      new DuplicationMeasuringService(measuring, say, loaded, rules).measure(
        RepositoryRoot.of(root),
        repository,
        settings.duplication as DuplicationSettings,
        true,
      ),
  );

  const complexity = attempt(
    "complexity",
    settings.warnings.complexity,
    (loaded) => {
      const measured = new ComplexityScope(
        repository,
        policy,
        rules,
        behaviour,
      ).measure(
        ports.source,
        RepositoryRoot.of(root),
        say,
        loaded,
        new ComplexityLimit(settings),
      );

      complexityValues = measured.values;

      return [...measured.warnings];
    },
  );

  const sensed = senseStructure(
    repository,
    policy,
    settings,
    context,
    behaviour,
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

export function runStructureAnalysis(
  ports: StructureAnalysisPorts,
  input: StructureAnalysisInput,
): StructureRun {
  const { root, repository, policy, settings, parsers } = input;
  const behaviour = new LanguageBehaviour(ports.languages.rules());
  const { commit, modified } = new ScannedCommit(repository);
  const context = { commit: commit ?? "", modified };
  let sensed: StructureResult;
  let complexityValues: Record<string, number> | null = null;
  let duplicationWarnings: Warning[] | null = null;
  let measureError: string | null = null;

  if (parsers !== null) {
    const measurement = measureStructure(ports, { ...input, parsers });

    sensed = measurement.sensed;
    complexityValues = measurement.complexityValues;
    duplicationWarnings = measurement.duplicationWarnings;
    measureError = measurement.error;
  } else {
    const plain = senseStructure(
      repository,
      policy,
      settings,
      context,
      behaviour,
    );

    sensed = {
      ...plain,
      document: new FindingsCarry(settings).carried(
        ports.findings.readStructure(RepositoryRoot.of(root)),
        plain.document,
      ),
    };
  }

  if (commit === null) {
    return { sensed, commit, error: measureError };
  }

  try {
    ports.findings.save(RepositoryRoot.of(root), sensed.document);

    if (parsers !== null) {
      ports.findings.saveStructureOverlay(RepositoryRoot.of(root), {
        commit,
        modified,
        repository,
        complexity: complexityValues,
        functionLength: functionLengths(repository, policy, behaviour),
        duplication:
          duplicationWarnings?.map((warning) => warning.toFinding()) ?? null,
      });
    }

    return { sensed, commit, error: measureError };
  } catch (error) {
    return { sensed, commit, error: (error as Error).message };
  }
}
