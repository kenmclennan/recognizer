import type { GitRef } from "../shared/git-ref.value-object.js";

export type ChangeKind =
  | { kind: "commit"; sha: string }
  | { kind: "branch"; name: string }
  | { kind: "pr"; number: number }
  | { kind: "range"; from: string }
  | { kind: "other" };

export class ChangeName {
  private constructor(readonly value: string) {}

  static of(text: string): ChangeName {
    return new ChangeName(text);
  }

  static ofCommit(label: string): ChangeName {
    return new ChangeName(`commit ${label}`);
  }

  static ofBranch(ref: string): ChangeName {
    return new ChangeName(`branch ${ref}`);
  }

  static ofPullRequest(number: number): ChangeName {
    return new ChangeName(`pull request #${number}`);
  }

  static ofRange(older: string, newer: string): ChangeName {
    return new ChangeName(`${older} to ${newer}`);
  }

  kind(head: GitRef): ChangeKind {
    if (/^commit ([0-9a-f]+)$/i.test(this.value)) {
      return { kind: "commit", sha: head.value };
    }

    const pull = /^pull request #(\d+)$/.exec(this.value);

    if (pull !== null) {
      return { kind: "pr", number: Number(pull[1]) };
    }

    const branch = /^branch (.+)$/.exec(this.value);

    if (branch !== null) {
      return branch[1] === head.value
        ? { kind: "branch", name: head.value }
        : { kind: "other" };
    }

    const range = /^(\S+) to \S+$/.exec(this.value);

    return range === null
      ? { kind: "other" }
      : { kind: "range", from: range[1] as string };
  }
}
