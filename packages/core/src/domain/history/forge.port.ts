import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface ForgeResult {
  readonly started: boolean;
  readonly status: number | null;
  readonly document: unknown;
  readonly stderr: string;
  readonly timedOut?: boolean;
}

export interface Forge {
  run(
    root: RepositoryRoot,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<ForgeResult>;
}
