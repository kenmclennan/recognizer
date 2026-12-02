import type { ScanTicksRepository } from "../../../domain/configuration/scan-ticks.repository.js";
import type { ScanTicksWrite } from "../services/held-scan-ticks.service.js";
import { HeldScanTicksService } from "../services/held-scan-ticks.service.js";
import type { WriteScanTicks } from "./write-scan-ticks.port.js";

export class WriteScanTicksUseCase implements WriteScanTicks {
  private readonly held: HeldScanTicksService;

  constructor(repository: ScanTicksRepository) {
    this.held = new HeldScanTicksService(repository);
  }

  execute(folder: string, ticks: ScanTicksWrite): void {
    this.held.writeScanTicks(folder, ticks);
  }
}
