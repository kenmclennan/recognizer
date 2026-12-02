import type { PublishedKeys } from "./published-keys.value-object.js";

export class ForbidList {
  private constructor(private readonly subject: PublishedKeys["subject"]) {}

  static in(subject: PublishedKeys["subject"]): ForbidList {
    return new ForbidList(subject);
  }

  isSatisfiedBy(path: string[]): boolean {
    return (
      this.subject === "policy" && path.length === 1 && path[0] === "forbid"
    );
  }
}
