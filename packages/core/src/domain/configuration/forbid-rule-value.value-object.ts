import type { NodeKind } from "./node-kind.value-object.js";
import type { PublishedKeys } from "./published-keys.value-object.js";

export class ForbidRuleValue {
  private constructor(private readonly raw: string) {}

  static of(raw: string): ForbidRuleValue {
    return new ForbidRuleValue(raw);
  }

  rule(): string {
    return this.raw.replace(/^forbid=/, "");
  }

  isRemovalFrom(
    subject: PublishedKeys["subject"],
    key: string,
    existingKind: NodeKind,
  ): boolean {
    return (
      subject === "policy" &&
      key === "forbid" &&
      existingKind === "list" &&
      (this.raw.startsWith("forbid={") || this.raw.startsWith("{"))
    );
  }
}
