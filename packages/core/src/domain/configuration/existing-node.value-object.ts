import type { EditSteps } from "./edit-step.value-object.js";
import type { NodeKind } from "./node-kind.value-object.js";
import type { PublishedKey } from "./published-keys.value-object.js";

export class ExistingNode {
  private constructor(private readonly kind: NodeKind) {}

  static of(kind: NodeKind): ExistingNode {
    return new ExistingNode(kind);
  }

  phrase(): string {
    if (this.kind === "section") {
      return "a section";
    }

    if (this.kind === "list") {
      return "a list";
    }

    return "a scalar";
  }

  switchesToMap(entryType: PublishedKey["type"], steps: EditSteps): boolean {
    return (
      this.kind === "section" &&
      entryType === "boolean" &&
      steps.holdsSettingsAt(steps.count())
    );
  }

  occupantRefusal(key: string, switches: boolean): string | null {
    if (this.kind === "empty" || this.kind === "scalar" || switches) {
      return null;
    }

    const remedy =
      this.kind === "section"
        ? "remove it with --remove-section first"
        : "remove it with --unset first";

    return `${key} is ${this.phrase()}; ${remedy}`;
  }

  notAListRefusal(key: string): string {
    return `${key} is ${this.phrase()}, not a list`;
  }

  notASectionRefusal(section: string): string {
    return `${section} is ${this.phrase()}, not a section`;
  }

  descentRefusal(facts: {
    parent: string;
    subject: string;
    wantsList: boolean;
  }): string {
    const where = facts.parent === "" ? `the ${facts.subject}` : facts.parent;
    const wanted = facts.wantsList ? "a list of entries" : "a section";

    return `${where} is ${this.phrase()}, not ${wanted}`;
  }
}
