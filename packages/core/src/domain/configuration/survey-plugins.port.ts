import type { InstalledPlugin } from "../plugins/installed-plugin.entity.js";
import type { InstalledScannerReads } from "../plugins/installed-scanner-reads.value-object.js";
import type { PluginFacts } from "../plugins/plugin-manifest.value-object.js";
import type {
  PluginAnswer,
  SurveyRequest,
} from "./survey-answer.value-object.js";

export interface SurveyPlugins {
  installedReads(): InstalledScannerReads;
  pluginFacts(): PluginFacts;
  answers(
    request: SurveyRequest,
    asked: readonly InstalledPlugin[],
  ): Promise<PluginAnswer[]>;
}
