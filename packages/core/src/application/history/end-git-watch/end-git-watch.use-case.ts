import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { WindowId } from "../../../domain/history/window-id.value-object.js";
import type { EndGitWatch } from "./end-git-watch.port.js";

export class EndGitWatchUseCase implements EndGitWatch {
  constructor(private readonly windows: ScanWindowRepository<WindowId>) {}

  execute(window: WindowId): void {
    const found = this.windows.find(window);

    if (found.held) {
      this.windows.put(window, found.window.watching(null));
    }
  }
}
