import {
  type EditOutcome,
  KeyEdits,
  type KeyReadOutcome,
  type Listing,
  type PublishedKeys,
} from "@recognizer/core";
import { YamlKeyedTextAdapter } from "./adapters/filesystem/yaml-keyed-text-adapter.js";

const KEYED = new YamlKeyedTextAdapter();

export type { EditOutcome, Listing };

export function setValue(
  text: string,
  published: PublishedKeys,
  key: string,
  raw: string,
): EditOutcome {
  return KeyEdits.of(KEYED, text, published).set(key, raw);
}

export function addValue(
  text: string,
  published: PublishedKeys,
  key: string,
  raw: string,
): EditOutcome {
  return KeyEdits.of(KEYED, text, published).add(key, raw);
}

export function unsetValue(
  text: string,
  published: PublishedKeys,
  key: string,
  raw?: string,
): EditOutcome {
  return KeyEdits.of(KEYED, text, published).unset(key, raw);
}

export function removeSection(
  text: string,
  published: PublishedKeys,
  section: string,
): EditOutcome {
  return KeyEdits.of(KEYED, text, published).removeSection(section);
}

export function addSection(
  text: string,
  published: PublishedKeys,
  section: string,
): EditOutcome {
  return KeyEdits.of(KEYED, text, published).addSection(section);
}

export function listKeys(text: string, published: PublishedKeys): Listing {
  return KeyEdits.of(KEYED, text, published).list();
}

export function readKey(
  text: string,
  published: PublishedKeys,
  key: string,
): KeyReadOutcome {
  return KeyEdits.of(KEYED, text, published).read(key);
}
