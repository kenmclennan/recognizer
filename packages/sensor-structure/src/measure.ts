import {
  GrammarCatalogue,
  LanguageBehaviour,
  LongFunctionFindings,
  PluginName,
  RepositoryRoot,
  type SensorFindings,
  SourceFileName,
  StructureMeasuringService,
  UnitCache,
  type UnmeasuredPart,
} from "@recognizer/core";
import {
  DigestAdapter,
  duplicatedLines,
  installedScannerPlugins,
  loadStructureInputs,
  nodeIo,
  PublishedLanguagesAdapter,
  SourceFilesAdapter,
} from "recognizer/sensor-library";
import { GrammarRulesAdapter } from "./adapters/grammar-rules-adapter.js";
import { ParsingAdapter } from "./adapters/parsing-adapter.js";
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

export async function measure(
  root: string,
  settings: SensorSettings,
): Promise<Measured> {
  const { repository, policy } = loadStructureInputs(root);
  const rules = new GrammarRulesAdapter(installedScannerPlugins).rules();
  const catalogue = new GrammarCatalogue(rules);
  const wanted = [
    ...new Set(
      repository.files.flatMap((file) => {
        const rule = catalogue.ruleFor(new SourceFileName(file.path));

        return rule === null ? [] : [rule.name];
      }),
    ),
  ];
  const parsers = await new ParsingAdapter().loadParsers(wanted);
  const measured = new StructureMeasuringService({
    findings: {
      readUnitCache: () => ({ cache: UnitCache.empty(), problem: null }),
      writeUnitCache: () => ({ problem: null }),
    },
    source: new SourceFilesAdapter(nodeIo()),
    digest: new DigestAdapter(),
    languages: new PublishedLanguagesAdapter(installedScannerPlugins),
  }).measure({
    say: () => {},
    root: RepositoryRoot.of(root),
    repository,
    policy,
    settings: settings.structure,
    parsers,
    rules,
    sensor: PluginName.of(NAME),
  });

  const behaviour = new LanguageBehaviour(
    new PublishedLanguagesAdapter(installedScannerPlugins).rules(),
  );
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
        : duplicatedLines(
            measured.duplicationWarnings.map((warning) => warning.toFinding()),
          ),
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
