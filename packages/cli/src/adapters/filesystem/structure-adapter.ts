import { join } from "node:path";
import type {
  RepositoryRoot,
  ScanLanguage,
  StructureRepository,
} from "@recognizer/core";
import { Repository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { Language } from "../../detect.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { FilesystemFailure } from "./filesystem-failure.js";
import { CACHE, CachedScanFile, cacheFile } from "./scan-cache-adapter.js";
import { scanFileText } from "./scan-translator.js";

export class StructureAdapter implements StructureRepository {
  constructor(private readonly io: Io) {}

  exists(at: RepositoryRoot): boolean {
    const root = at.value;

    try {
      this.io.readDir(root);

      return true;
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return false;
    }
  }

  save(
    at: RepositoryRoot,
    scanLanguage: ScanLanguage,
    scanned: Repository,
  ): void {
    const root = at.value;
    const language = scanLanguage.value;

    const [only] = scanned.extractions;

    if (scanned.extractions.length !== 1 || only?.language !== language) {
      throw new Error(
        `cannot save ${language}: the repository holds ${scanned.extractions.map((one) => one.language).join(", ") || "no extraction"}`,
      );
    }

    ensureCacheIgnore(this.io, cacheFile(root, language as Language));

    this.io.writeFile(
      cacheFile(root, language as Language),
      scanFileText(scanned),
    );
  }

  discard(at: RepositoryRoot, scanLanguage: ScanLanguage): boolean {
    const root = at.value;
    const language = scanLanguage.value;

    const path = cacheFile(root, language as Language);

    if (!this.io.exists(path)) {
      return false;
    }

    this.io.remove(path);

    return true;
  }

  read(at: RepositoryRoot): Repository {
    const root = at.value;

    let names: string[] = [];

    try {
      names = this.io.readDir(join(root, CACHE)).map(({ name }) => name);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return Repository.empty;
    }

    const languages = names
      .map((name) => /^scan\.(.+)\.json$/.exec(name)?.[1])
      .filter((language): language is string => language !== undefined)
      .sort();
    const parts: Repository[] = [];

    for (const language of languages) {
      const cached = new CachedScanFile(this.io).read(
        root,
        language as Language,
      );

      switch (cached.kind) {
        case "loaded":
          parts.push(cached.repository);
          break;
        case "absent":
        case "stale":
          break;
        case "corrupt":
          throw cached.refusal();
      }
    }

    return Repository.join(parts);
  }
}
