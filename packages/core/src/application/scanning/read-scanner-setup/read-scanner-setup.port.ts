import type { ScannerSetup } from "../../../domain/scanning/scanners.port.js";

export interface ReadScannerSetup {
  read(root: string): ScannerSetup;
}
