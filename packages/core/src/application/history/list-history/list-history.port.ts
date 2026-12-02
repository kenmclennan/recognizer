import type { HistoryRow } from "../../../domain/history/history-log.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface HistoryReply {
  readonly branch: string | null;
  readonly rows: HistoryRow[];
  readonly skipped: number;
}

export interface ListHistory {
  execute(root: RepositoryRoot): Promise<HistoryReply>;
}
