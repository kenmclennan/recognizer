import { CommitId } from "./commit-id.value-object.js";

export class GitRef {
  private static readonly SYNTAX = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./@+-]*$/;

  private constructor(readonly value: string) {}

  static isValid(text: string): boolean {
    return GitRef.SYNTAX.test(text);
  }

  static parse(text: string): GitRef | null {
    return GitRef.isValid(text) ? new GitRef(text) : null;
  }

  static of(text: string): GitRef {
    return new GitRef(text);
  }

  shown(): string {
    const id = CommitId.parse(this.value);

    return id?.isFull() ? id.short() : this.value;
  }

  equals(other: GitRef): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }

  toJSON(): string {
    return this.value;
  }
}
