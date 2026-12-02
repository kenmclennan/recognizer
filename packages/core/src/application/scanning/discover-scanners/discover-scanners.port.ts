import type { ScannerDiscovery } from "../../../domain/scanning/scanners.port.js";

export interface DiscoverScanners {
  discover(): ScannerDiscovery;
}
