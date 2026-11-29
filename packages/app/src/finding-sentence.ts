import { File, type Finding } from "@recognizer/core";
import { findingRecordOf, renderSentence } from "recognizer";
import { EMPTY_CATALOG, type FindingCatalog } from "./finding-catalog";

export type SentenceInput = {
  record: Finding;
  reported: boolean;
  published?: string | null;
};

export function shortName(path: string): string {
  return File.nameOf(path);
}

export function sentenceOf(
  input: SentenceInput,
  catalog: FindingCatalog = EMPTY_CATALOG,
): string {
  const { record, reported, published = null } = input;

  if (reported) {
    return record.summary;
  }

  const planned = catalog.groupFor(record.kind);

  if (planned !== undefined) {
    return renderSentence(
      {
        kind: planned.pattern,
        group: { name: planned.name, ...planned.help },
        help: "",
        sentence: planned.sentence,
      },
      findingRecordOf(record),
    );
  }

  return published ?? record.summary;
}
