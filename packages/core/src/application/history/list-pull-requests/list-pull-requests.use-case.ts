import type { Forge } from "../../../domain/history/forge.port.js";
import { ForgeReply } from "../../../domain/history/forge-reply.value-object.js";
import { PullRequests } from "../../../domain/history/pull-requests.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type {
  ListPullRequests,
  PullRequestsReply,
} from "./list-pull-requests.port.js";

export interface ListPullRequestsPorts {
  readonly forge: Forge;
  readonly limiter: LimiterService;
}

export class ListPullRequestsUseCase implements ListPullRequests {
  static readonly LIMIT = "50";
  private static readonly FIELDS =
    "number,title,headRefName,headRefOid,author,updatedAt,isDraft,statusCheckRollup";

  constructor(private readonly ports: ListPullRequestsPorts) {}

  async execute(root: RepositoryRoot): Promise<PullRequestsReply> {
    const result = await this.ports.limiter.run(() =>
      this.ports.forge.run(
        root,
        [
          "pr",
          "list",
          "--state",
          "open",
          "--limit",
          ListPullRequestsUseCase.LIMIT,
          "--json",
          ListPullRequestsUseCase.FIELDS,
        ],
        ForgeReply.TIMEOUT_MS,
      ),
    );
    const reply = ForgeReply.of(result, "gh pr list failed");
    const parsed =
      reply.status === "ok"
        ? PullRequests.of(reply.document).parsed()
        : { rows: [], skipped: 0 };

    return { status: reply.status, detail: reply.detail, ...parsed };
  }
}
