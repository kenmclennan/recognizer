import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type {
  ReadWorkingTree,
  WorkingTreeReply,
} from "./read-working-tree.port.js";

export interface ReadWorkingTreePorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export class ReadWorkingTreeUseCase implements ReadWorkingTree {
  constructor(private readonly ports: ReadWorkingTreePorts) {}

  async execute(root: RepositoryRoot): Promise<WorkingTreeReply> {
    const entries = await this.ports.limiter.run(() =>
      this.ports.git.workingTree(root),
    );

    return { entries: entries ?? [] };
  }
}
