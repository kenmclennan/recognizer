import type { Digest, PublishedLanguages, SourceFiles } from "@recognizer/core";
import { LanguageBehaviour } from "@recognizer/core";
import { FindingsCarry } from "../../../domain/measurement/duplication/findings-carry.value-object.js";
import { ScannedCommit } from "../../../domain/measurement/scanned-commit.value-object.js";
import { LongFunctionFindings } from "../../../domain/measurement/structure/long-function-findings.value-object.js";
import type { StructureFindingsRepository } from "../../../domain/measurement/structure/structure-findings.repository.js";
import {
  type StructureResult,
  StructureSensing,
} from "../../../domain/measurement/structure/structure-sensing.value-object.js";
import type {
  StructureAnalysisInput,
  StructureMeasurement,
  StructureMeasuringService,
} from "../services/structure-measuring.service.js";
import type {
  RunStructureAnalysis,
  StructureRun,
} from "./run-structure-analysis.port.js";

export interface StructureAnalysisPorts {
  readonly findings: StructureFindingsRepository;
  readonly source: SourceFiles;
  readonly digest: Digest;
  readonly languages: PublishedLanguages;
}

export class RunStructureAnalysisUseCase implements RunStructureAnalysis {
  constructor(
    private readonly ports: StructureAnalysisPorts,
    private readonly measuring: StructureMeasuringService,
  ) {}

  run(input: StructureAnalysisInput): StructureRun {
    const { root, repository, policy, parsers } = input;
    const behaviour = new LanguageBehaviour(this.ports.languages.rules());
    const { commit, modified } = new ScannedCommit(repository);
    const measurement =
      parsers === null
        ? null
        : this.measuring.measure({
            ...input,
            parsers,
          });
    const sensed = measurement?.sensed ?? this.carried(input, behaviour);
    const measureError = measurement?.error ?? null;

    if (commit === null) {
      return { sensed, commit, error: measureError };
    }

    try {
      this.ports.findings.save(root, sensed.document);

      if (measurement !== null) {
        this.ports.findings.saveStructureOverlay(root, {
          commit,
          modified,
          repository,
          complexity: measurement.complexityValues,
          functionLength: new LongFunctionFindings(
            repository,
            policy,
            behaviour,
          ).lengths(),
          duplication: this.duplicationOf(measurement),
        });
      }

      return { sensed, commit, error: measureError };
    } catch (error) {
      return { sensed, commit, error: (error as Error).message };
    }
  }

  private carried(
    input: StructureAnalysisInput,
    behaviour: LanguageBehaviour,
  ): StructureResult {
    const { root, repository, policy, settings } = input;
    const { commit, modified } = new ScannedCommit(repository);
    const plain = new StructureSensing(
      repository,
      policy,
      settings,
      behaviour,
    ).sense({ sensor: input.sensor, commit: commit ?? "", modified });

    return {
      ...plain,
      document: new FindingsCarry(settings).carried(
        this.ports.findings.readStructure(root),
        plain.document,
      ),
    };
  }

  private duplicationOf(measurement: StructureMeasurement) {
    return (
      measurement.duplicationWarnings?.map((warning) => warning.toFinding()) ??
      null
    );
  }
}
