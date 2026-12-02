import { CommitId } from "../../domain/shared/commit-id.value-object.js";
import type { ScanFileText } from "../../domain/visualisation/scan-cache-repository.js";
import type { HistoricalPorts } from "./internal/historical-ports.js";
import { type Failed, notACommit, scanAt } from "./internal/historical-scan.js";

export type ScansAtCommit =
  | { ok: true; scans: readonly ScanFileText[] }
  | Failed;

export function scansAtCommit(
  ports: HistoricalPorts,
  root: string,
  commit: string,
): Promise<ScansAtCommit> {
  if (!CommitId.isAbbreviated(commit)) {
    return Promise.resolve(notACommit(commit));
  }

  return ports.comparisons.once(`${root}\0${commit}`, () =>
    scanAt(ports, root, commit, []),
  );
}
