import type {
  ScanWindowKey,
  ScanWindowRepository,
} from "../../../domain/history/scan-window.repository.js";
import type { ClearScanOrigin } from "./clear-scan-origin.port.js";

export class ClearScanOriginUseCase<K extends ScanWindowKey>
  implements ClearScanOrigin<K>
{
  constructor(private readonly windows: ScanWindowRepository<K>) {}

  execute(key: K, closed = false): null {
    if (closed) {
      this.windows.drop(key);

      return null;
    }

    const found = this.windows.find(key);

    if (found.held) {
      this.windows.put(key, found.window.withoutOrigin());
    }

    return null;
  }
}
