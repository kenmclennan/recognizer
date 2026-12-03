import { InvalidRequest } from "../invalid-request.js";
import { RequestRefused } from "../request-refused.js";
import { CommitId } from "../shared/commit-id.value-object.js";
import type { Git } from "../shared/git.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ChangeFacts } from "./stale-reason.value-object.js";
import type { ViewChange } from "./view.entity.js";

export class ViewRange {
  static isValidRef(ref: string): boolean {
    return /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./@+-]*$/.test(ref);
  }

  static parse(text: string): ViewRange | null {
    const at = text.indexOf("..");

    if (at < 0) {
      return null;
    }

    const base = text.slice(0, at);
    const head = text.slice(at + 2);

    return ViewRange.isValidRef(base) && ViewRange.isValidRef(head)
      ? new ViewRange(base, head)
      : null;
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

  static between(base: string, head: string): ViewRange | null {
    return ViewRange.isValidRef(base) && ViewRange.isValidRef(head)
      ? new ViewRange(base, head)
      : null;
  }

  static of(change: {
    readonly base: string;
    readonly head: string;
  }): ViewRange {
    return new ViewRange(change.base, change.head);
  }

  private constructor(
    readonly base: string,
    readonly head: string,
  ) {}

  text(): string {
    return `${this.base}..${this.head}`;
  }

  requireKnownIn(root: RepositoryRoot, git: Pick<Git, "resolveRef">): void {
    for (const ref of [this.base, this.head]) {
      if (git.resolveRef(root, ref) === null) {
        throw new RequestRefused([`unknown ref: ${ref}`]);
      }
    }
  }

  facts(
    root: RepositoryRoot,
    git: Pick<Git, "resolveRef" | "isAncestor">,
  ): ChangeFacts {
    const headCommit = git.resolveRef(root, this.head);
    const baseCommit = git.resolveRef(root, this.base);
    const merged =
      headCommit !== null &&
      baseCommit !== null &&
      headCommit !== baseCommit &&
      git.isAncestor(root, headCommit, baseCommit);

    return { headCommit, baseCommit, merged };
  }

  change(): ViewChange {
    return { base: this.base, head: this.head, kind: { kind: "other" } };
  }

  chip(name: string | undefined): { text: string; title: string } {
    return {
      text:
        name ?? `${ViewRange.shown(this.base)}..${ViewRange.shown(this.head)}`,
      title: this.text(),
    };
  }

  private static shown(ref: string): string {
    const id = CommitId.parse(ref);

    return id?.isFull() ? id.short() : ref;
  }
}
