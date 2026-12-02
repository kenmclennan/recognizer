import { HistoryLog } from "../../../domain/history/history-log.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { HistoryReply, ListHistory } from "./list-history.port.js";

export interface ListHistoryPorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export class ListHistoryUseCase implements ListHistory {
  static readonly LIMIT = 200;

  constructor(private readonly ports: ListHistoryPorts) {}

  async execute(root: RepositoryRoot): Promise<HistoryReply> {
    const result = await this.ports.limiter.run(() =>
      this.ports.git.history(root, ListHistoryUseCase.LIMIT),
    );

    if (!result.ok) {
      throw new Error(result.error);
    }

    return {
      branch: this.ports.git.branch(root),
      ...HistoryLog.of(result.text).parsed(),
    };
  }
}
