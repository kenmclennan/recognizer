import type { ScanWindowKey } from "../../../domain/history/scan-window.repository.js";

export interface ClearScanOrigin<K extends ScanWindowKey> {
  execute(key: K, closed?: boolean): null;
}
