import { BranchListing } from "../../../domain/history/history-log.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { BranchesReply, ListBranches } from "./list-branches.port.js";

export interface ListBranchesPorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export class ListBranchesUseCase implements ListBranches {
  static readonly LIMIT = 100;

  constructor(private readonly ports: ListBranchesPorts) {}

  async execute(root: RepositoryRoot): Promise<BranchesReply> {
    const result = await this.ports.limiter.run(() =>
      this.ports.git.branches(root, ListBranchesUseCase.LIMIT),
    );

    if (!result.ok) {
      throw new Error(result.error);
    }

    const counted = await this.ports.limiter.run(() =>
      this.ports.git.branchCount(root),
    );
    return {
      defaultRef: this.ports.git.defaultRef(root),
      total: Math.max(counted ?? 0, BranchListing.of(result.text).lineCount()),
      ...BranchListing.of(result.text).parsed(),
    };
  }
}
