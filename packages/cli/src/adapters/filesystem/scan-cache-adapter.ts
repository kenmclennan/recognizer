import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type {
  CachedScan,
  ScanCacheRepository,
  ScanFileText,
} from "@recognizer/core";
import { CorruptCache, RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { Language } from "../../detect.js";
import { judgeScanVersion, SCAN_SCHEMA_VERSION } from "../../scan.js";
import { FilesystemFailure } from "./filesystem-failure.js";
import { readRepository } from "./scan-translator.js";

export const CACHE = join(RepositoryRoot.FOLDER, "cache");
const SCAN_FILE = /^scan\.[^/]+\.json$/;

export class ScanCacheAdapter implements ScanCacheRepository {
  read(repository: RepositoryRoot): readonly ScanFileText[] {
    const root = repository.value;
    let names: string[];

    try {
      names = readdirSync(join(root, CACHE));
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return [];
    }

    const files: ScanFileText[] = [];

    for (const file of names.filter((name) => SCAN_FILE.test(name)).sort()) {
      const path = join(root, CACHE, file);

      try {
        if (lstatSync(path).isFile()) {
          files.push({ file, text: readFileSync(path, "utf8") });
        }
      } catch {}
    }

    return files;
  }
}

export function cacheFile(root: string, language: Language): string {
  return join(root, CACHE, `scan.${language}.json`);
}

export class CachedScanFile {
  constructor(private readonly io: Io) {}

  read(root: string, language: Language): CachedScan {
    const path = cacheFile(root, language);
    const file = relative(root, path);
    let text: string;

    try {
      text = this.io.readFile(path);
    } catch (error) {
      if (FilesystemFailure.of(error).isAbsentPath()) {
        return { kind: "absent" };
      }

      return new CorruptCache(file, this.messageOf(error));
    }

    let document: unknown;

    try {
      document = JSON.parse(text);
    } catch (error) {
      return new CorruptCache(file, this.messageOf(error));
    }

    const version = (document as { schema_version?: unknown } | null)
      ?.schema_version;

    if (
      typeof version === "number" &&
      Number.isInteger(version) &&
      judgeScanVersion(version) === "broken"
    ) {
      return { kind: "stale", version };
    }

    if (
      typeof version === "number" &&
      Number.isInteger(version) &&
      judgeScanVersion(version) === "newer"
    ) {
      return new CorruptCache(
        file,
        `it has schema_version ${version}, newer than the ${SCAN_SCHEMA_VERSION} this recognizer reads`,
      );
    }

    try {
      return {
        kind: "loaded",
        repository: readRepository([{ language, document }]),
      };
    } catch (error) {
      return new CorruptCache(file, this.messageOf(error));
    }
  }

  private messageOf(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);

    return text.split("\n").join("; ");
  }
}
