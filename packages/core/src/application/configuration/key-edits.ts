import {
  type DocumentEdit,
  KeyDocument,
  type KeyReadOutcome,
  type Listing,
} from "../../domain/configuration/key-document.js";
import type { PublishedKeys } from "../../domain/configuration/published-keys.js";
import type { KeyedText } from "./ports/keyed-text.js";

export type EditOutcome =
  | { status: "ok"; text: string }
  | { status: "absent" }
  | { status: "refused"; reason: string };

function documentOf(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
): KeyDocument {
  return new KeyDocument(published, (subject) => keyed.open(text, subject));
}

function outcomeOf(
  doc: KeyDocument,
  text: string,
  edit: DocumentEdit,
): EditOutcome {
  if (edit.status !== "ok") {
    return edit;
  }

  return { status: "ok", text: edit.changed ? doc.emit() : text };
}

export function setKeyValue(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  key: string,
  raw: string,
): EditOutcome {
  const doc = documentOf(keyed, text, published);

  return outcomeOf(doc, text, doc.set(key, raw));
}

export function addKeyValue(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  key: string,
  raw: string,
): EditOutcome {
  const doc = documentOf(keyed, text, published);

  return outcomeOf(doc, text, doc.add(key, raw));
}

export function unsetKeyValue(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  key: string,
  raw?: string,
): EditOutcome {
  const doc = documentOf(keyed, text, published);

  return outcomeOf(doc, text, doc.unset(key, raw));
}

export function removeKeySection(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  section: string,
): EditOutcome {
  const doc = documentOf(keyed, text, published);

  return outcomeOf(doc, text, doc.removeSection(section));
}

export function addKeySection(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  section: string,
): EditOutcome {
  const doc = documentOf(keyed, text, published);

  return outcomeOf(doc, text, doc.addSection(section));
}

export function readKeyValue(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
  key: string,
): KeyReadOutcome {
  return documentOf(keyed, text, published).get(key);
}

export function listKeyed(
  keyed: KeyedText,
  text: string,
  published: PublishedKeys,
): Listing {
  return documentOf(keyed, text, published).list();
}
