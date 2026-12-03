import type { RememberedScanTicks } from "./remembered-scan-ticks.value-object.js";

export interface ScanTicksRepository {
  load(): RememberedScanTicks;
  store(ticks: RememberedScanTicks): void;
}
