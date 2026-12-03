import { InvalidRequest } from "../invalid-request.js";
import { RequestRefused } from "../request-refused.js";
import { CommitId } from "../shared/commit-id.value-object.js";
import type { Git } from "../shared/git.port.js";
import { GitRef } from "../shared/git-ref.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ChangeFacts } from "./stale-reason.value-object.js";
import type { ViewChange, ViewChangeInput } from "./view.entity.js";

export class ViewRange {
  static isValidRef(ref: string): boolean {
    return GitRef.isValid(ref);
  }

  static parse(text: string): ViewRange | null {
    const at = text.indexOf("..");

    if (at < 0) {
      return null;
    }

    const base = GitRef.parse(text.slice(0, at));
    const head = GitRef.parse(text.slice(at + 2));

    return base === null || head === null ? null : new ViewRange(base, head);
  }

  static asked(text: string): ViewRange {
    const range = ViewRange.parse(text);

    if (range === null) {
      throw new InvalidRequest([
        `invalid range: ${text} (expected <base>..<head>, each a git ref)`,
      ]);
    }

    return range;
  }

  static between(base: GitRef | null, head: GitRef | null): ViewRange | null {
    return base === null || head === null ? null : new ViewRange(base, head);
  }

  static of(change: ViewChangeInput): ViewRange {
    return new ViewRange(GitRef.of(change.base), GitRef.of(change.head));
  }

  private constructor(
    readonly base: GitRef,
    readonly head: GitRef,
  ) {}

  text(): string {
    return `${this.base.value}..${this.head.value}`;
  }

  requireKnownIn(root: RepositoryRoot, git: Pick<Git, "resolveRef">): void {
    for (const ref of [this.base, this.head]) {
      if (git.resolveRef(root, ref.value) === null) {
        throw new RequestRefused([`unknown ref: ${ref.value}`]);
      }
    }
  }

  resolvedIn(root: RepositoryRoot, git: Pick<Git, "resolveRef">) {
    return {
      baseCommit: ViewRange.resolved(root, git, this.base),
      headCommit: ViewRange.resolved(root, git, this.head),
    };
  }

  facts(
    root: RepositoryRoot,
    git: Pick<Git, "resolveRef" | "isAncestor">,
  ): ChangeFacts {
    const { baseCommit, headCommit } = this.resolvedIn(root, git);
    const merged =
      headCommit !== null &&
      baseCommit !== null &&
      !headCommit.equals(baseCommit) &&
      git.isAncestor(root, headCommit.value, baseCommit.value);

    return { headCommit, baseCommit, merged };
  }

  change(): ViewChange {
    return {
      base: this.base.value,
      head: this.head.value,
      kind: { kind: "other" },
    };
  }

  chip(name: string | undefined): { text: string; title: string } {
    return {
      text: name ?? `${this.base.shown()}..${this.head.shown()}`,
      title: this.text(),
    };
  }

  private static resolved(
    root: RepositoryRoot,
    git: Pick<Git, "resolveRef">,
    ref: GitRef,
  ): CommitId | null {
    const commit = git.resolveRef(root, ref.value);

    return commit === null ? null : CommitId.parse(commit);
  }
}
