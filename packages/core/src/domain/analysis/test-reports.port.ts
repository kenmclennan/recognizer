import type { InstalledPlugin } from "../plugins/installed-plugin.entity.js";
import type { InstalledScannerReads } from "../plugins/installed-scanner-reads.value-object.js";
import type { PluginFacts } from "../plugins/plugin-manifest.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type TestReportsRead =
  | { readonly kind: "reported"; readonly entries: Map<string, string> }
  | { readonly kind: "failed"; readonly reason: string };

export interface TestReports {
  installedReads(): InstalledScannerReads;
  pluginFacts(): PluginFacts;
  entries(
    root: RepositoryRoot,
    scanners: readonly InstalledPlugin[],
  ): TestReportsRead;
}
