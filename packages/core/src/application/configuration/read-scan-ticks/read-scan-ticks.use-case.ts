import type { ScanTicksRepository } from "../../../domain/configuration/scan-ticks.repository.js";
import type { StoredScanTicks } from "../services/held-scan-ticks.service.js";
import { HeldScanTicksService } from "../services/held-scan-ticks.service.js";
import type { ReadScanTicks } from "./read-scan-ticks.port.js";

export class ReadScanTicksUseCase implements ReadScanTicks {
  private readonly ticks: HeldScanTicksService;

  constructor(repository: ScanTicksRepository) {
    this.ticks = new HeldScanTicksService(repository);
  }

  execute(folder: string): StoredScanTicks {
    return this.ticks.readScanTicks(folder);
  }
}
