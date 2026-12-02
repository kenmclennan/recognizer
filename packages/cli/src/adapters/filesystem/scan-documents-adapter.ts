import { readFileSync } from "node:fs";
import type { Repository, ScanDocumentRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import {
  SCAN_BREAKING_VERSIONS,
  SCAN_SCHEMA_VERSION,
  validateAcceptedScan,
} from "../../scan.js";
import type { ScanDoc } from "./scan-document-types.js";
import { assemble, languageOfDocument } from "./scan-translator.js";

export class ScanDocumentsAdapter implements ScanDocumentRepository {
  readonly schemaVersion = SCAN_SCHEMA_VERSION;
  readonly breakingVersions = SCAN_BREAKING_VERSIONS;

  constructor(
    private readonly io: Pick<Io, "readFile"> = {
      readFile: (path) => readFileSync(path, "utf8"),
    },
  ) {}

  text(path: string): string {
    return this.io.readFile(path);
  }

  repository(
    inputs: readonly { language: string | null; document: unknown }[],
    mode: "validated" | "unchecked",
  ): Repository {
    if (mode === "validated") {
      return assemble(
        inputs.map(({ language, document }) => {
          const valid = validateAcceptedScan(document);

          return {
            language: language ?? languageOfDocument(valid),
            document: valid,
          };
        }),
      );
    }

    return assemble(
      inputs.map(({ language, document }) => {
        const loose = document as ScanDoc;

        return {
          language: language ?? languageOfDocument(loose),
          document: loose,
        };
      }),
    );
  }
}
