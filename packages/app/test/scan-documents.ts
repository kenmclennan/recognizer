import { type Repository, repositoryToWire } from "@recognizer/core";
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
    repository: repositoryToWire(
      repositoryOfDocuments([
        { language: scan.language, document: scan.document },
      ]),
    ),
  };
}
