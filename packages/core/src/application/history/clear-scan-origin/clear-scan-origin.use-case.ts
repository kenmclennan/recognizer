import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type { ClearScanOrigin } from "./clear-scan-origin.port.js";

export class ClearScanOriginUseCase implements ClearScanOrigin {
  constructor(private readonly windows: ScanWindowsService) {}

  execute(key: string, closed = false): null {
    if (closed) {
      this.windows.drop(key);

      return null;
    }

    const window = this.windows.find(key);

    if (window !== undefined) {
      this.windows.put(key, window.withoutOrigin());
    }

    return null;
  }
}
