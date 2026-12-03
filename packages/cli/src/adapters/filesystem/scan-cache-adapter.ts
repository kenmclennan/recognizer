import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  Repository,
  ScanCacheRepository,
  ScanFileText,
} from "@recognizer/core";
import { RepositoryRoot } from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { Language } from "../../detect.js";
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

export function readCachedRepository(
  io: Io,
  root: string,
  language: Language,
): Repository | null {
  try {
    return readRepository([
      {
        language,
        document: JSON.parse(io.readFile(cacheFile(root, language))),
      },
    ]);
  } catch {
    return null;
  }
}
