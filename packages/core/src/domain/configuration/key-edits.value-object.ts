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
    private readonly text: string,
    private readonly published: PublishedKeys,
  ) {}

  static of(text: string, published: PublishedKeys): KeyEdits {
    return new KeyEdits(text, published);
  }

  refusalSuffix(reason: string): string {
    return this.published.notAnswering !== null &&
      /^no such key|is not a valid/.test(reason)
      ? `; ${this.published.notAnswering}`
      : "";
  }

  edit(
    keyed: KeyedText,
    verb: KeyVerb,
    key: string,
    value: string | undefined,
  ): EditOutcome {
    switch (verb) {
      case "set":
        return this.set(keyed, key, value as string);
      case "add":
        return this.add(keyed, key, value as string);
      case "unset":
        return this.unset(keyed, key, value);
      case "remove-section":
        return this.removeSection(keyed, key);
      default:
        return this.addSection(keyed, key);
    }
  }

  set(keyed: KeyedText, key: string, raw: string): EditOutcome {
    const doc = this.document(keyed);

    return this.outcomeOf(doc, doc.set(key, raw));
  }

  add(keyed: KeyedText, key: string, raw: string): EditOutcome {
    const doc = this.document(keyed);

    return this.outcomeOf(doc, doc.add(key, raw));
  }

  unset(keyed: KeyedText, key: string, raw?: string): EditOutcome {
    const doc = this.document(keyed);

    return this.outcomeOf(doc, doc.unset(key, raw));
  }

  removeSection(keyed: KeyedText, section: string): EditOutcome {
    const doc = this.document(keyed);

    return this.outcomeOf(doc, doc.removeSection(section));
  }

  addSection(keyed: KeyedText, section: string): EditOutcome {
    const doc = this.document(keyed);

    return this.outcomeOf(doc, doc.addSection(section));
  }

  read(keyed: KeyedText, key: string): KeyReadOutcome {
    return this.document(keyed).get(key);
  }

  list(keyed: KeyedText): Listing {
    return this.document(keyed).list();
  }

  private document(keyed: KeyedText): KeyDocument {
    return new KeyDocument(this.published, (subject) =>
      keyed.open(this.text, subject),
    );
  }

  private outcomeOf(doc: KeyDocument, edit: DocumentEdit): EditOutcome {
    if (edit.status !== "ok") {
      return edit;
    }

    return { status: "ok", text: edit.changed ? doc.emit() : this.text };
  }
}
