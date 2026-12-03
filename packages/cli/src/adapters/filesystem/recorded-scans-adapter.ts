import { join } from "node:path";
import {
  InvalidRequest,
  type RecordedScan,
  type RecordedScanRepository,
  type RepositoryRoot,
  type ScanCacheRepository,
  type ScanFileText,
} from "@recognizer/core";
import { judgeScanVersion } from "../../scan.js";
import { CACHE } from "./scan-cache-adapter.js";
import type { DocumentSelection } from "./scan-document-types.js";
import { selectionOf } from "./scan-translator.js";

const REQUIRED = [
  "extensions",
  "skip_directory_names",
  "skip_directory_prefixes",
  "skip_directory_suffixes",
  "skip_directories_containing",
  "skip_file_globs",
] as const;

export class RecordedScansAdapter implements RecordedScanRepository {
  constructor(private readonly cache: ScanCacheRepository) {}

  read(root: RepositoryRoot): readonly RecordedScan[] {
    return this.cache
      .read(root)
      .map((scan) => this.recorded(scan))
      .filter((scan): scan is RecordedScan => scan !== null);
  }

  private recorded(scan: ScanFileText): RecordedScan | null {
    let value: unknown;

    try {
      value = JSON.parse(scan.text);
    } catch (error) {
      throw this.unparsed(scan, `not JSON: ${(error as Error).message}`);
    }

    if (typeof value !== "object" || value === null) {
      throw this.unparsed(scan, "not a JSON object");
    }

    const { files, selection, commit, schema_version } = value as {
      commit?: unknown;
      files?: unknown;
      selection?: unknown;
      schema_version?: unknown;
    };

    if (
      typeof schema_version === "number" &&
      Number.isInteger(schema_version) &&
      judgeScanVersion(schema_version) === "broken"
    ) {
      return null;
    }

    if (!Array.isArray(files) || !this.isSelection(selection)) {
      throw this.unparsed(scan, "it records no files or selection");
    }

    const recorded: { path: string; hash: string }[] = [];

    for (const file of files) {
      const { path, hash } = (file ?? {}) as { path?: unknown; hash?: unknown };

      if (typeof path !== "string" || typeof hash !== "string") {
        throw this.unparsed(scan, "a file has no path or hash");
      }

      recorded.push({ path, hash });
    }

    return {
      files: recorded,
      selection: selectionOf(selection),
      commit: typeof commit === "string" && commit !== "" ? commit : null,
    };
  }

  private isSelection(value: unknown): value is DocumentSelection {
    if (typeof value !== "object" || value === null) {
      return false;
    }

    const selection = value as Record<string, unknown>;

    return (
      REQUIRED.every((key) => this.strings(selection[key])) &&
      ["skip_paths", "input_file_globs", "input_absent_paths"].every(
        (key) => selection[key] === undefined || this.strings(selection[key]),
      )
    );
  }

  private strings(value: unknown): boolean {
    return (
      Array.isArray(value) && value.every((item) => typeof item === "string")
    );
  }

  private unparsed(scan: ScanFileText, reason: string): InvalidRequest {
    return new InvalidRequest([
      `${join(CACHE, scan.file)} is not a readable scan: ${reason}; fix or remove it`,
    ]);
  }
}
