import type { ConfigRepository } from "../../../domain/config-repository.js";
import type { ScannerSetup } from "../../../domain/scanning/scanners.port.js";
import type { ReadScannerSetup } from "./read-scanner-setup.port.js";

export class ReadScannerSetupUseCase implements ReadScannerSetup {
  constructor(private readonly config: ConfigRepository) {}

  read(root: string): ScannerSetup {
    return this.config.scannerSetup(root);
  }
}
