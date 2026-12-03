import { InvalidEntity } from "../invalid-entity.js";

export class CommitId {
  static readonly SHORT_LENGTH = 7;
  private static readonly FULL = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
  private static readonly ABBREVIATED = /^[0-9a-f]{7,64}$/;

  private constructor(readonly value: string) {}

  static isFull(text: string): boolean {
    return CommitId.FULL.test(text);
  }

  static isAbbreviated(text: string): boolean {
    return CommitId.ABBREVIATED.test(text);
  }

  static parse(text: string): CommitId | null {
    return CommitId.isAbbreviated(text) ? new CommitId(text) : null;
  }

  static of(text: string): CommitId {
    const id = CommitId.parse(text);

    if (id === null) {
      throw new InvalidEntity(
        "CommitId",
        "a commit id is 7 to 64 lowercase hexadecimal characters",
        text,
      );
    }

    return id;
  }

  static shorten(text: string): string {
    return CommitId.isFull(text) ? text.slice(0, CommitId.SHORT_LENGTH) : text;
  }

  isFull(): boolean {
    return CommitId.FULL.test(this.value);
  }

  short(): string {
    return this.value.slice(0, CommitId.SHORT_LENGTH);
  }

  equals(other: CommitId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }

  toJSON(): string {
    return this.value;
  }
}
