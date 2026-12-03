import type { StoredScanTicks } from "../../../domain/configuration/remembered-scan-ticks.value-object.js";
import type { ScanTicksRepository } from "../../../domain/configuration/scan-ticks.repository.js";
import type { ReadScanTicks } from "./read-scan-ticks.port.js";

export class ReadScanTicksUseCase implements ReadScanTicks {
  constructor(private readonly repository: ScanTicksRepository) {}

  execute(folder: string): StoredScanTicks {
    return this.repository.load().heldFor(folder);
  }
}
