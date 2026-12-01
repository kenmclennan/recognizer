import {
  DEFAULT_STRUCTURE_SETTINGS,
  grammarFor,
  measureStructure,
  type SensorFindings,
} from "@recognizer/core";
import {
  DigestAdapter,
  GrammarRulesAdapter,
  installedScannerPlugins,
  loadParsers,
  loadStructureInputs,
  nodeIo,
  PublishedLanguagesAdapter,
  SourceFilesAdapter,
} from "recognizer/sensor-library";
import type { SensorSettings } from "./settings.js";

export interface Measured {
  document: SensorFindings | null;
  commit: string | null;
  modified: boolean;
  files: number;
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
      settings: {
        ...DEFAULT_STRUCTURE_SETTINGS,
        long_function_limit: settings.long_function_limit,
      },
      parsers,
      rules,
    },
  );

  return {
    document: measured.error === null ? measured.sensed.document : null,
    commit: measured.commit,
    modified: measured.modified,
    files: repository.files.length,
    error: measured.error,
  };
}
