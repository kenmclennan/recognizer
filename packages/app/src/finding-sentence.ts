import { File, type Finding } from "@recognizer/core";
import { FindingSentence, findingRecordOf } from "recognizer";
import type { FindingCatalog } from "./finding-catalog";

export type SentenceInput = {
  record: Finding;
  reported: boolean;
};

export function shortName(path: string): string {
  return File.nameOf(path);
}

export function sentenceOf(
  input: SentenceInput,
  catalog: FindingCatalog,
): string {
  const { record, reported } = input;

  if (reported) {
    return record.summary;
  }

  const planned = catalog.groupFor(record.kind);

  if (planned !== undefined) {
    return new FindingSentence({
      kind: planned.pattern,
      sentence: planned.sentence,
    }).render(findingRecordOf(record));
  }

  return record.summary;
}
