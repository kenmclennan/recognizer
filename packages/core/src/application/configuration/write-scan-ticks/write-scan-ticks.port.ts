import type { ScanTicksWrite } from "../../../domain/configuration/remembered-scan-ticks.value-object.js";

export interface WriteScanTicks {
  execute(folder: string, ticks: ScanTicksWrite): void;
}
