import type { Member } from "../../member.js";

export class AbstractMemberSpecification {
  isSatisfiedBy(member: Member): boolean {
    if (member.kind === "interface") {
      return true;
    }

    return (
      (member.kind === "class" || member.kind === "type") &&
      ((member.tags ?? []) as string[]).includes("abstract")
    );
  }
}
