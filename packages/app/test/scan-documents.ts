import { type Repository, RepositoryWire } from "@recognizer/core";
import { readRepository } from "recognizer";
import type { StructureScan } from "../src/scan-report";

export function repositoryOfDocuments(
  inputs: { language: string; document: unknown }[],
): Repository {
  return readRepository(inputs);
}

export function wireScanOf(scan: {
  file: string;
  language: string;
  document: unknown;
}): StructureScan {
  return {
    file: scan.file,
    language: scan.language,
    repository: RepositoryWire.of(
      repositoryOfDocuments([
        { language: scan.language, document: scan.document },
      ]),
    ),
  };
}
