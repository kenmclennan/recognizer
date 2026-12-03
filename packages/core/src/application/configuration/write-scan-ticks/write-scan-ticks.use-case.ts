import type { ScanTicksWrite } from "../../../domain/configuration/remembered-scan-ticks.value-object.js";
import type { ScanTicksRepository } from "../../../domain/configuration/scan-ticks.repository.js";
import type { WriteScanTicks } from "./write-scan-ticks.port.js";

export class WriteScanTicksUseCase implements WriteScanTicks {
  constructor(private readonly repository: ScanTicksRepository) {}

  execute(folder: string, ticks: ScanTicksWrite): void {
    this.repository.store(this.repository.load().remembering(folder, ticks));
  }
}
