import {
  coreSentenceOf,
  functionLengths,
  grammarFor,
  LanguageBehaviour,
  measureStructure,
  type SensorFindings,
  type UnmeasuredPart,
} from "@recognizer/core";
import {
  DigestAdapter,
  duplicatedLines,
  GrammarRulesAdapter,
  installedScannerPlugins,
  loadParsers,
  loadStructureInputs,
  nodeIo,
  PublishedLanguagesAdapter,
  SourceFilesAdapter,
} from "recognizer/sensor-library";
import { type OverlayValues, overlayInputs, overlayValues } from "./overlay.js";
import type { SensorSettings } from "./settings.js";
import { unmeasuredPartsOf } from "./unmeasured.js";

export interface Measured {
  document: SensorFindings | null;
  commit: string | null;
  modified: boolean;
  files: number;
  summaries: string[];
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
  const wanted = [
    ...new Set(
      repository.files.flatMap((file) => {
        const rule = grammarFor(file.path, rules);

        return rule === null ? [] : [rule.name];
      }),
    ),
  ];
  const parsers = await loadParsers(wanted);
  const measured = measureStructure(
    {
      findings: {
        readUnitCache: () => ({ cache: {}, problem: null }),
        writeUnitCache: () => null,
      },
      source: new SourceFilesAdapter(nodeIo()),
      digest: new DigestAdapter(),
      languages: new PublishedLanguagesAdapter(installedScannerPlugins),
    },
    {
      say: () => {},
      root,
      repository,
      policy,
      settings: settings.structure,
      parsers,
      rules,
    },
  );

  const behaviour = new LanguageBehaviour(
    new PublishedLanguagesAdapter(installedScannerPlugins).rules(),
  );
  const values = overlayValues({
    complexity: measured.complexityValues,
    functionLength: functionLengths(repository, policy, behaviour),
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
    summaries: measured.sensed.document.findings.map(
      (finding) => coreSentenceOf(finding) ?? finding.summary,
    ),
    values,
    overlayInputs: overlayInputs(repository, values),
    unmeasuredParts: unmeasuredPartsOf(settings.structure),
    error: measured.error,
  };
}
