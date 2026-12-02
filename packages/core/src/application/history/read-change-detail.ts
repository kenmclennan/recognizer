import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import type { HistoryPorts } from "./history-ports.js";
import {
  type BranchTip,
  type CommitDetail,
  type PullDetail,
  parseBranchTip,
  parseCommitDetail,
  parsePullDetail,
} from "./history-rows.js";
import { type GhStatus, runGh } from "./list-pull-requests.js";

const CHANGE_PULL_FIELDS =
  "number,title,body,state,isDraft,author,statusCheckRollup";
const BRANCH_PULL_FIELDS = "number,title,isDraft,author,statusCheckRollup";

export interface PullDetailReply {
  readonly status: GhStatus;
  readonly detail: string;
  readonly pull: PullDetail | null;
}

export interface ChangeDetailReply {
  readonly commit: CommitDetail | null;
  readonly tip: BranchTip | null;
  readonly pull: PullDetailReply | null;
  readonly defaultRef: string | null;
}

function pullDetailOf(reply: {
  status: GhStatus;
  detail: string;
  text: string;
}): PullDetailReply {
  return {
    status: reply.status,
    detail: reply.detail,
    pull: parsePullDetail(reply),
  };
}

export async function readChangeDetail(
  ports: HistoryPorts,
  root: string,
  kind: string,
  reference: string,
): Promise<ChangeDetailReply> {
  const { git, limiter } = ports;

  if (kind === "commit" || kind === "branch") {
    const resolved = await limiter.run(async () =>
      git.resolveRef(RepositoryRoot.of(root), reference),
    );

    if (resolved === null) {
      throw new Error(`not a ${kind}: ${reference}`);
    }

    if (kind === "commit") {
      return {
        commit: parseCommitDetail(
          await limiter.run(() =>
            git.commitDetail(RepositoryRoot.of(root), reference),
          ),
        ),
        tip: null,
        pull: null,
        defaultRef: null,
      };
    }

    const tip = await limiter.run(() =>
      git.tipSummary(RepositoryRoot.of(root), reference),
    );
    const pull = await runGh(
      ports,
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
        BRANCH_PULL_FIELDS,
      ],
      "gh pr list failed",
    );

    return {
      commit: null,
      tip: parseBranchTip(tip),
      pull: pullDetailOf(pull),
      defaultRef: git.defaultRef(RepositoryRoot.of(root)),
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

    const pull = await runGh(
      ports,
      root,
      ["pr", "view", reference, "--json", CHANGE_PULL_FIELDS],
      "gh pr view failed",
    );

    return {
      commit: null,
      tip: null,
      pull: pullDetailOf(pull),
      defaultRef: git.defaultRef(RepositoryRoot.of(root)),
    };
  }

  throw new Error(`unknown change kind: ${kind}`);
}
