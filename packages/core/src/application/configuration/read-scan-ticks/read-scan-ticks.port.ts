import type { StoredScanTicks } from "../../../domain/configuration/remembered-scan-ticks.value-object.js";

export interface ReadScanTicks {
  execute(folder: string): StoredScanTicks;
}
