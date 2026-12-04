import {
  LanguageBehaviour,
  PluginName,
  type PublishedLanguages,
  RepositoryRoot,
  type SensorFindings,
  type UnmeasuredPart,
} from "@recognizer/core";
import {
  DuplicatedLines,
  loadStructureInputs,
} from "recognizer/sensor-library";
import type { StructureMeasuringService } from "./application/measurement/services/structure-measuring.service.js";
import type { GrammarRules } from "./domain/grammar-rules.port.js";
import { GrammarCatalogue } from "./domain/measurement/duplication/grammar-catalogue.value-object.js";
import { SourceFileName } from "./domain/measurement/duplication/source-file-name.value-object.js";
import { LongFunctionFindings } from "./domain/measurement/structure/long-function-findings.value-object.js";
import type { Parsing } from "./domain/parsing.port.js";
import { NAME } from "./manifest.js";
import { type OverlayValues, overlayInputs, overlayValues } from "./overlay.js";
import type { SensorSettings } from "./settings.js";
import { unmeasuredPartsOf } from "./unmeasured.js";

export interface Measured {
  document: SensorFindings | null;
  commit: string | null;
  modified: boolean;
  files: number;
  values: OverlayValues;
  overlayInputs: Record<string, string>;
  unmeasuredParts: UnmeasuredPart[];
  error: string | null;
}

export interface StructureSensorParts {
  readonly grammarRules: GrammarRules;
  readonly parsing: Parsing;
  readonly languages: PublishedLanguages;
  readonly measuring: StructureMeasuringService;
}

export class StructureSensor {
  constructor(private readonly parts: StructureSensorParts) {}

  async measure(root: string, settings: SensorSettings): Promise<Measured> {
    const { repository, policy } = loadStructureInputs(root);
    const rules = this.parts.grammarRules.rules();
    const catalogue = new GrammarCatalogue(rules);
    const wanted = [
      ...new Set(
        repository.files.flatMap((file) => {
          const rule = catalogue.ruleFor(new SourceFileName(file.path));

          return rule === null ? [] : [rule.name];
        }),
      ),
    ];
    const parsers = await this.parts.parsing.loadParsers(wanted);
    const measured = this.parts.measuring.measure({
      say: () => {},
      root: RepositoryRoot.of(root),
      repository,
      policy,
      settings: settings.structure,
      parsers,
      rules,
      sensor: PluginName.of(NAME),
    });

    const behaviour = new LanguageBehaviour(this.parts.languages.rules());
    const values = overlayValues({
      complexity: measured.complexityValues,
      functionLength: new LongFunctionFindings(
        repository,
        policy,
        behaviour,
      ).lengths(),
      duplication:
        measured.duplicationWarnings === null
          ? null
          : new DuplicatedLines(
              measured.duplicationWarnings.map((warning) =>
                warning.toFinding(),
              ),
            ).byModule(),
      modules: measured.sensed.metrics,
      folders: measured.sensed.folder_metrics,
    });

    return {
      document: measured.error === null ? measured.sensed.document : null,
      commit: measured.commit,
      modified: measured.modified,
      files: repository.files.length,
      values,
      overlayInputs: overlayInputs(repository, values),
      unmeasuredParts: unmeasuredPartsOf(settings.structure),
      error: measured.error,
    };
  }
}
