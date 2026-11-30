export type ChangeKind =
  | { kind: "commit"; sha: string }
  | { kind: "branch"; name: string }
  | { kind: "pr"; number: number }
  | { kind: "range"; from: string }
  | { kind: "other" };

export class ChangeKinds {
  static commitName(label: string): string {
    return `commit ${label}`;
  }

  static branchName(ref: string): string {
    return `branch ${ref}`;
  }

  static pullRequestName(number: number): string {
    return `pull request #${number}`;
  }

  static rangeName(older: string, newer: string): string {
    return `${older} to ${newer}`;
  }

  static fromName(name: string | undefined, head: string): ChangeKind {
    if (name === undefined) {
      return { kind: "other" };
    }

    if (/^commit ([0-9a-f]+)$/i.test(name)) {
      return { kind: "commit", sha: head };
    }

    const pull = /^pull request #(\d+)$/.exec(name);

    if (pull !== null) {
      return { kind: "pr", number: Number(pull[1]) };
    }

    const branch = /^branch (.+)$/.exec(name);

    if (branch !== null) {
      return branch[1] === head
        ? { kind: "branch", name: head }
        : { kind: "other" };
    }

    const range = /^(\S+) to \S+$/.exec(name);

    return range === null
      ? { kind: "other" }
      : { kind: "range", from: range[1] as string };
  }
}
