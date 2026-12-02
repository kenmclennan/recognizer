import { RetiredKeys } from "./retired-keys.specification.js";

export type EditVerb = "set" | "add" | "unset";

export type RetiredUnsetDecision =
  | { kind: "none" }
  | { kind: "unset-retired"; path: string[] }
  | { kind: "refused"; reason: string };

export class EditedKey {
  private constructor(
    private readonly key: string,
    private readonly retired: RetiredKeys,
  ) {}

  static of(key: string): EditedKey {
    return new EditedKey(key, RetiredKeys.standard());
  }

  sectionRefusal(): string {
    return `${this.key} is a section, not a key`;
  }

  sectionUnsetRefusal(): string {
    return `${this.key} is a section; remove it with --remove-section`;
  }

  retiredWriteRefusal(resolved: boolean): string | null {
    const retired = this.retired.keyFor(this.key);

    if (
      retired !== undefined &&
      (resolved || this.key !== retired.path.join("."))
    ) {
      return retired.message;
    }

    return null;
  }

  retiredUnsetDecision(raw: string | undefined): RetiredUnsetDecision {
    const retired = this.retired.keyFor(this.key);

    if (retired === undefined) {
      return { kind: "none" };
    }

    return raw === undefined && this.key === retired.path.join(".")
      ? { kind: "unset-retired", path: retired.path }
      : { kind: "refused", reason: retired.message };
  }

  valueCountRefusal(verb: EditVerb, multi: boolean): string | null {
    if (verb === "set" && multi) {
      return `${this.key} holds a list; add an item with --add`;
    }

    if (verb === "add" && !multi) {
      return `${this.key} holds one value; set it without --add`;
    }

    if (verb === "unset" && !multi) {
      return `${this.key} holds one value; unset it without a value`;
    }

    return null;
  }

  unreachableRefusal(verb: "set" | "add" | "add-section"): string {
    if (verb === "set") {
      return `${this.key} cannot be set here`;
    }

    return verb === "add"
      ? `${this.key} cannot be added to here`
      : `${this.key} cannot be added here`;
  }
}
