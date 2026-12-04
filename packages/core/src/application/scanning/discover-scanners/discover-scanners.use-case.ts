import { RegisteredPluginSet } from "../../../domain/plugins/registered-plugin-set.value-object.js";
import type {
  ScannerDiscovery,
  ScannerQueries,
} from "../../../domain/scanning/scanners.port.js";
import type { DiscoverScanners } from "./discover-scanners.port.js";

export class DiscoverScannersUseCase implements DiscoverScanners {
  constructor(
    private readonly scanners: Pick<
      ScannerQueries,
      "installedReads" | "pluginFacts"
    >,
  ) {}

  discover(): ScannerDiscovery {
    const reads = this.scanners.installedReads();
    const { plugins, unreadable } = new RegisteredPluginSet(
      reads.registered,
    ).discover(reads.reader(), this.scanners.pluginFacts(), ["scanner"]);

    return { installed: plugins.length, scanners: plugins, unreadable };
  }
}
