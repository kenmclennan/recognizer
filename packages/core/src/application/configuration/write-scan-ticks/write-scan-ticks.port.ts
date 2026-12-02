import type { ScanTicksWrite } from "../services/held-scan-ticks.service.js";

export interface WriteScanTicks {
  execute(folder: string, ticks: ScanTicksWrite): void;
}
