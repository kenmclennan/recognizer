import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type SetupScanOutcome = { ok: true } | { ok: false; reason: string };

export interface SetupScan {
  extract(
    root: RepositoryRoot,
    onLine: (line: string) => void,
  ): Promise<SetupScanOutcome>;
}
