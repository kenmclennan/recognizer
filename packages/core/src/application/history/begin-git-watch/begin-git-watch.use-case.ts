import { GitSettle } from "../../../domain/history/git-settle.value-object.js";
import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { WindowId } from "../../../domain/history/window-id.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { BeginGitWatch } from "./begin-git-watch.port.js";

export interface GitWatchPorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export class BeginGitWatchUseCase implements BeginGitWatch {
  constructor(
    private readonly ports: GitWatchPorts,
    private readonly windows: ScanWindowRepository<WindowId>,
  ) {}

  async execute(window: WindowId, root: RepositoryRoot): Promise<void> {
    const snapshot = await this.ports.limiter.run(() =>
      this.ports.git.stateSnapshot(root),
    );

    this.windows.put(
      window,
      this.windows.get(window).watching(GitSettle.from(snapshot)),
    );
  }
}
