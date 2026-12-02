import { refusesScanVersion } from "../../domain/plugins/manifest.js";
import type { Repository } from "../../domain/repository.js";
import {
  type RepositoryWire,
  repositoryToWire,
} from "../../domain/visualisation/repository-wire.js";
import type { ScanFileText } from "../../domain/visualisation/scan-cache-repository.js";
import type { ScanDocumentRepository } from "../../domain/visualisation/scan-document-repository.js";

export interface StructureScan {
  file: string;
  language: string;
  repository: RepositoryWire;
}

interface ReadScan {
  file: string;
  language: string;
  document: unknown;
  repository: Repository;
}

export function languageOfScanFile(file: string): string {
  return (
    /^scan\.(.+)\.json$/.exec(file.split("/").pop() ?? "")?.[1] ?? "unknown"
  );
}

export interface StructureRead {
  scans: StructureScan[];
  notices: string[];
}

interface ScansRead {
  scans: ReadScan[];
  notices: string[];
}

function isList(value: unknown): boolean {
  return Array.isArray(value);
}

function refusal(
  documents: ScanDocumentRepository,
  file: string,
  text: string,
): ReadScan | string {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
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
    refusesScanVersion(
      version,
      documents.schemaVersion,
      documents.breakingVersions,
    );

  if (refused) {
    return `${file} has schema_version ${String(version)}; this viewer reads ${documents.schemaVersion}`;
  }

  if (
    !isList(document.modules) ||
    !isList(document.edges) ||
    !isList(document.foreign)
  ) {
    return `${file} is not a scan: it lacks the files, edges and foreign lists`;
  }

  const language = languageOfScanFile(file);

  try {
    const repository = documents.repository(
      [{ language, document }],
      "validated",
    );

    return { file, language, document, repository };
  } catch (error) {
    return `${file} is not a valid scan: ${(error as Error).message}`;
  }
}

function readScans(
  documents: ScanDocumentRepository,
  files: readonly ScanFileText[],
): ScansRead {
  const read: ScansRead = { scans: [], notices: [] };

  for (const { file, text } of files) {
    const outcome = refusal(documents, file, text);

    if (typeof outcome === "string") {
      read.notices.push(outcome);
    } else {
      read.scans.push(outcome);
    }
  }

  return read;
}

export function readStructure(
  documents: ScanDocumentRepository,
  files: readonly ScanFileText[],
): StructureRead {
  const read = readScans(documents, files);

  return {
    scans: read.scans.map(({ file, language, repository }) => ({
      file,
      language,
      repository: repositoryToWire(repository),
    })),
    notices: read.notices,
  };
}

type Historical =
  | { ok: false; reason: string }
  | ({ ok: true } & Record<string, unknown>);

function typedScans(
  documents: ScanDocumentRepository,
  files: readonly ScanFileText[],
): StructureScan[] | string {
  const read = readStructure(documents, files);

  return read.notices[0] ?? read.scans;
}

export function typedHistorical(
  documents: ScanDocumentRepository,
  reply: Historical,
): Historical {
  if (!reply.ok) {
    return reply;
  }

  const typed: Record<string, unknown> = { ...reply };

  for (const key of ["scans", "baseScans", "headScans"]) {
    if (key in reply) {
      const scans = typedScans(documents, reply[key] as ScanFileText[]);

      if (typeof scans === "string") {
        return { ok: false, reason: scans };
      }

      typed[key] = scans;
    }
  }

  return typed as Historical;
}

export function repositoryOfScans(
  documents: ScanDocumentRepository,
  files: readonly ScanFileText[],
): Repository | null {
  const read = readScans(documents, files);

  if (read.scans.length === 0) {
    return null;
  }

  return documents.repository(
    read.scans.map(({ language, document }) => ({ language, document })),
    "validated",
  );
}

export type ReadScanFile =
  | { ok: true; repository: Repository }
  | { ok: false; stage: "read" | "parse"; detail: string };

export function readScanFile(
  documents: ScanDocumentRepository,
  path: string,
  options: { validate: boolean },
): ReadScanFile {
  let text: string;

  try {
    text = documents.text(path);
  } catch (error) {
    return { ok: false, stage: "read", detail: (error as Error).message };
  }

  let document: unknown;

  try {
    document = JSON.parse(text);
  } catch (error) {
    return { ok: false, stage: "parse", detail: (error as Error).message };
  }

  return {
    ok: true,
    repository: documents.repository(
      [{ language: null, document }],
      options.validate ? "validated" : "unchecked",
    ),
  };
}
