import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type { EndGitWatch } from "./end-git-watch.port.js";

export class EndGitWatchUseCase implements EndGitWatch {
  constructor(private readonly windows: ScanWindowsService) {}

  execute(window: string): void {
    const current = this.windows.find(window);

    if (current !== undefined) {
      this.windows.put(window, current.watching(null));
    }
  }
}
