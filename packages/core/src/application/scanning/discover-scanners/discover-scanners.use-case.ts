import type {
  ScannerDiscovery,
  ScannerQueries,
} from "../../../domain/scanning/scanners.port.js";
import type { DiscoverScanners } from "./discover-scanners.port.js";

export class DiscoverScannersUseCase implements DiscoverScanners {
  constructor(private readonly scanners: ScannerQueries) {}

  discover(): ScannerDiscovery {
    return this.scanners.discover();
  }
}
