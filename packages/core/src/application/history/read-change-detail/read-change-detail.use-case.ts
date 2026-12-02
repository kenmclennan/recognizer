import { CommitMessage } from "../../../domain/history/commit-message.value-object.js";
import type { Forge } from "../../../domain/history/forge.port.js";
import { ForgeReply } from "../../../domain/history/forge-reply.value-object.js";
import { PullRequests } from "../../../domain/history/pull-requests.value-object.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type {
  ChangeDetailReply,
  PullDetailReply,
  ReadChangeDetail,
} from "./read-change-detail.port.js";

export interface ReadChangeDetailPorts {
  readonly git: Git;
  readonly forge: Forge;
  readonly limiter: LimiterService;
}

export class ReadChangeDetailUseCase implements ReadChangeDetail {
  private static readonly CHANGE_PULL_FIELDS =
    "number,title,body,state,isDraft,author,statusCheckRollup";
  private static readonly BRANCH_PULL_FIELDS =
    "number,title,isDraft,author,statusCheckRollup";

  constructor(private readonly ports: ReadChangeDetailPorts) {}

  async execute(
    root: RepositoryRoot,
    kind: string,
    reference: string,
  ): Promise<ChangeDetailReply> {
    const { git, limiter } = this.ports;

    if (kind === "commit" || kind === "branch") {
      const resolved = await limiter.run(async () =>
        git.resolveRef(root, reference),
      );

      if (resolved === null) {
        throw new Error(`not a ${kind}: ${reference}`);
      }

      if (kind === "commit") {
        return {
          commit: CommitMessage.of(
            await limiter.run(() => git.commitDetail(root, reference)),
          ).detail(),
          tip: null,
          pull: null,
          defaultRef: null,
        };
      }

      const tip = await limiter.run(() => git.tipSummary(root, reference));
      const pull = await this.pull(
        root,
        [
          "pr",
          "list",
          "--state",
          "open",
          "--head",
          reference,
          "--limit",
          "1",
          "--json",
          ReadChangeDetailUseCase.BRANCH_PULL_FIELDS,
        ],
        "gh pr list failed",
      );

      return {
        commit: null,
        tip: CommitMessage.of(tip).tip(),
        pull,
        defaultRef: git.defaultRef(root),
      };
    }

    if (kind === "pr") {
      if (
        reference === "" ||
        reference.length > 9 ||
        !/^[0-9]+$/.test(reference)
      ) {
        throw new Error(`not a pull request number: ${reference}`);
      }

      const pull = await this.pull(
        root,
        [
          "pr",
          "view",
          reference,
          "--json",
          ReadChangeDetailUseCase.CHANGE_PULL_FIELDS,
        ],
        "gh pr view failed",
      );

      return {
        commit: null,
        tip: null,
        pull,
        defaultRef: git.defaultRef(root),
      };
    }

    throw new Error(`unknown change kind: ${kind}`);
  }

  private async pull(
    root: RepositoryRoot,
    args: readonly string[],
    failure: string,
  ): Promise<PullDetailReply> {
    const result = await this.ports.limiter.run(() =>
      this.ports.forge.run(root, args, ForgeReply.TIMEOUT_MS),
    );
    const reply = ForgeReply.of(result, failure);

    return {
      status: reply.status,
      detail: reply.detail,
      pull: PullRequests.ofReply(reply).detail(),
    };
  }
}
