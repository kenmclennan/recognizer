import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type { GitWatchPoll, PollGitWatch } from "./poll-git-watch.port.js";

export class PollGitWatchUseCase implements PollGitWatch {
  constructor(
    private readonly ports: {
      readonly git: Git;
      readonly limiter: LimiterService;
    },
    private readonly windows: ScanWindowsService,
  ) {}

  async execute(window: string, root: RepositoryRoot): Promise<GitWatchPoll> {
    const settle = this.windows.find(window)?.settle ?? null;

    if (settle === null) {
      return { changed: false };
    }

    const snapshot = await this.ports.limiter.run(() =>
      this.ports.git.stateSnapshot(root),
    );

    if (snapshot === null) {
      return { changed: false };
    }

    const current = this.windows.find(window);

    if (current === undefined || current.settle !== settle) {
      return { changed: false };
    }

    const next = settle.poll(snapshot);

    this.windows.put(window, current.watching(next));

    return { changed: next.settled };
  }
}
