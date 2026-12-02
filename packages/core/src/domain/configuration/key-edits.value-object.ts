import {
  type DocumentEdit,
  KeyDocument,
  type KeyReadOutcome,
  type Listing,
} from "./key-document.entity.js";
import type { KeyedText } from "./keyed-text.port.js";
import type { PublishedKeys } from "./published-keys.value-object.js";

export type KeySubject = "config" | "policy";

export type KeyVerb =
  | "set"
  | "add"
  | "get"
  | "list"
  | "unset"
  | "remove-section"
  | "add-section";

export const MISSING_POLICY = "there is no policy at .recognizer/policy.yaml";

export type EditOutcome =
  | { status: "ok"; text: string }
  | { status: "absent" }
  | { status: "refused"; reason: string };

export class KeyEdits {
  private constructor(
    private readonly keyed: KeyedText,
    private readonly text: string,
    private readonly published: PublishedKeys,
  ) {}

  static of(
    keyed: KeyedText,
    text: string,
    published: PublishedKeys,
  ): KeyEdits {
    return new KeyEdits(keyed, text, published);
  }

  refusalSuffix(reason: string): string {
    return this.published.notAnswering !== null &&
      /^no such key|is not a valid/.test(reason)
      ? `; ${this.published.notAnswering}`
      : "";
  }

  edit(verb: KeyVerb, key: string, value: string | undefined): EditOutcome {
    switch (verb) {
      case "set":
        return this.set(key, value as string);
      case "add":
        return this.add(key, value as string);
      case "unset":
        return this.unset(key, value);
      case "remove-section":
        return this.removeSection(key);
      default:
        return this.addSection(key);
    }
  }

  set(key: string, raw: string): EditOutcome {
    const doc = this.document();

    return this.outcomeOf(doc, doc.set(key, raw));
  }

  add(key: string, raw: string): EditOutcome {
    const doc = this.document();

    return this.outcomeOf(doc, doc.add(key, raw));
  }

  unset(key: string, raw?: string): EditOutcome {
    const doc = this.document();

    return this.outcomeOf(doc, doc.unset(key, raw));
  }

  removeSection(section: string): EditOutcome {
    const doc = this.document();

    return this.outcomeOf(doc, doc.removeSection(section));
  }

  addSection(section: string): EditOutcome {
    const doc = this.document();

    return this.outcomeOf(doc, doc.addSection(section));
  }

  read(key: string): KeyReadOutcome {
    return this.document().get(key);
  }

  list(): Listing {
    return this.document().list();
  }

  private document(): KeyDocument {
    return new KeyDocument(this.published, (subject) =>
      this.keyed.open(this.text, subject),
    );
  }

  private outcomeOf(doc: KeyDocument, edit: DocumentEdit): EditOutcome {
    if (edit.status !== "ok") {
      return edit;
    }

    return { status: "ok", text: edit.changed ? doc.emit() : this.text };
  }
}
