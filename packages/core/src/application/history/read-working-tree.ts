import type { Git, WorkingTreeEntry } from "../../domain/shared/git.port.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../services/limiter.service.js";

export interface WorkingTreePorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export interface WorkingTreeReply {
  readonly entries: readonly WorkingTreeEntry[];
}

export async function readWorkingTree(
  ports: WorkingTreePorts,
  root: string,
): Promise<WorkingTreeReply> {
  const entries = await ports.limiter.run(() =>
    ports.git.workingTree(RepositoryRoot.of(root)),
  );

  return { entries: entries ?? [] };
}
