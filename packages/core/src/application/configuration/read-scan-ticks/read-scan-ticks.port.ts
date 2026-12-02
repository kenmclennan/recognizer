import type { StoredScanTicks } from "../services/held-scan-ticks.service.js";

export interface ReadScanTicks {
  execute(folder: string): StoredScanTicks;
}
