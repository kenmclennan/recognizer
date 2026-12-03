import { readFileSync } from "node:fs";
import {
  type HistoricalReply,
  type ReadScanFile,
  type Repository,
  RepositoryWire,
  type ScanDocumentRepository,
  type ScanFileText,
  type ScanLocation,
  ScanSchemaVersion,
  type StructureRead,
  type StructureScan,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import {
  SCAN_BREAKING_VERSIONS,
  SCAN_SCHEMA_VERSION,
  validateAcceptedScan,
} from "../../scan.js";
import type { ScanDoc } from "./scan-document-types.js";
import { assemble, languageOfDocument } from "./scan-translator.js";

interface ReadScan {
  readonly file: string;
  readonly language: string;
  readonly document: unknown;
  readonly repository: Repository;
}

interface ScansRead {
  readonly scans: ReadScan[];
  readonly notices: string[];
}

export class ScanDocumentsAdapter implements ScanDocumentRepository {
  constructor(
    private readonly io: Pick<Io, "readFile"> = {
      readFile: (path) => readFileSync(path, "utf8"),
    },
    private readonly schemaVersion: number = SCAN_SCHEMA_VERSION,
    private readonly breakingVersions: readonly number[] = SCAN_BREAKING_VERSIONS,
  ) {}

  text(location: ScanLocation): ScanFileText {
    return { file: location.value, text: this.io.readFile(location.value) };
  }

  file(location: ScanLocation, options: { validate: boolean }): ReadScanFile {
    let scan: ScanFileText;

    try {
      scan = this.text(location);
    } catch (error) {
      return { ok: false, stage: "read", detail: (error as Error).message };
    }

    let document: unknown;

    try {
      document = JSON.parse(scan.text);
    } catch (error) {
      return { ok: false, stage: "parse", detail: (error as Error).message };
    }

    return {
      ok: true,
      repository: this.repository(
        [{ language: null, document }],
        options.validate ? "validated" : "unchecked",
      ),
    };
  }

  structure(files: readonly ScanFileText[]): StructureRead {
    const read = this.readScans(files);

    return {
      scans: read.scans.map(({ file, language, repository }) => ({
        file,
        language,
        repository: RepositoryWire.of(repository),
      })),
      notices: read.notices,
    };
  }

  typedHistorical(reply: HistoricalReply): HistoricalReply {
    if (!reply.ok) {
      return reply;
    }

    const typed: Record<string, unknown> = { ...reply };

    for (const key of ["scans", "baseScans", "headScans"]) {
      if (key in reply) {
        const scans = this.typedScans(reply[key] as ScanFileText[]);

        if (typeof scans === "string") {
          return { ok: false, reason: scans };
        }

        typed[key] = scans;
      }
    }

    return typed as HistoricalReply;
  }

  repositoryOf(files: readonly ScanFileText[]): Repository | null {
    const read = this.readScans(files);

    if (read.scans.length === 0) {
      return null;
    }

    return this.repository(
      read.scans.map(({ language, document }) => ({ language, document })),
      "validated",
    );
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

  private typedScans(files: readonly ScanFileText[]): StructureScan[] | string {
    const read = this.structure(files);

    return read.notices[0] ?? read.scans;
  }

  private readScans(files: readonly ScanFileText[]): ScansRead {
    const read: ScansRead = { scans: [], notices: [] };

    for (const scan of files) {
      const outcome = this.refusal(scan);

      if (typeof outcome === "string") {
        read.notices.push(outcome);
      } else {
        read.scans.push(outcome);
      }
    }

    return read;
  }

  private refusal(scan: ScanFileText): ReadScan | string {
    const { file } = scan;
    let parsed: unknown;

    try {
      parsed = JSON.parse(scan.text);
    } catch (error) {
      return `${file} is not valid JSON: ${(error as Error).message}`;
    }

    const document = parsed as Record<string, unknown> | null;
    const version = document?.schema_version;

    if (typeof document !== "object" || document === null) {
      return `${file} is not a scan document`;
    }

    const refused =
      typeof version !== "number" ||
      !Number.isInteger(version) ||
      new ScanSchemaVersion(this.schemaVersion, this.breakingVersions).refuses(
        version,
      );

    if (refused) {
      return `${file} has schema_version ${String(version)}; this viewer reads ${this.schemaVersion}`;
    }

    if (
      !Array.isArray(document.modules) ||
      !Array.isArray(document.edges) ||
      !Array.isArray(document.foreign)
    ) {
      return `${file} is not a scan: it lacks the files, edges and foreign lists`;
    }

    const language = this.languageOf(file);

    try {
      const repository = this.repository([{ language, document }], "validated");

      return { file, language, document, repository };
    } catch (error) {
      return `${file} is not a valid scan: ${(error as Error).message}`;
    }
  }

  private languageOf(file: string): string {
    return (
      /^scan\.(.+)\.json$/.exec(file.split("/").pop() ?? "")?.[1] ?? "unknown"
    );
  }
}
