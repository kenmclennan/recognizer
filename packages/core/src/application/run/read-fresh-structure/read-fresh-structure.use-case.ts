import type { Repository } from "../../../domain/repository.js";
import type { ScanOutcome } from "../../../domain/run/scan-outcome.value-object.js";
import { InvalidRequest } from "../../../domain/run/scan-request.value-object.js";
import type { CachedScan } from "../../../domain/scanning/cached-scan.value-object.js";
import { CachedScans } from "../../../domain/scanning/cached-scans.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  FreshStructure,
  ReadFreshStructure,
} from "./read-fresh-structure.port.js";

export interface FreshSources {
  isDirectory(root: RepositoryRoot): boolean;
  validateConfig(root: RepositoryRoot): void;
  detect(root: RepositoryRoot): string[];
  readCached(root: RepositoryRoot, language: string): CachedScan;
  currentScans(root: RepositoryRoot, languages: string[]): Repository | null;
  extract(): ScanOutcome;
}

export class ReadFreshStructureUseCase implements ReadFreshStructure {
  constructor(private readonly sources: FreshSources) {}

  private readAll(
    root: RepositoryRoot,
    languages: string[],
  ): Repository | null {
    return CachedScans.of(
      languages.map((language) => this.sources.readCached(root, language)),
    ).repository();
  }

  private failureOf(outcome: ScanOutcome, root: RepositoryRoot): unknown {
    if (outcome.status === "failed" && outcome.reason === "invalid-request") {
      return new InvalidRequest(outcome.messages);
    }

    if (outcome.status === "failed" && outcome.reason === "crashed") {
      return outcome.error ?? new Error("scan crashed");
    }

    return new InvalidRequest([`recognizer scan failed in ${root.value}`]);
  }

  fresh(root: RepositoryRoot): FreshStructure {
    if (!this.sources.isDirectory(root)) {
      throw new InvalidRequest([
        `repository is not a directory: ${root.value}`,
      ]);
    }

    this.sources.validateConfig(root);

    const detected = this.sources.detect(root);

    if (detected.length > 0) {
      const cached = this.sources.currentScans(root, detected);

      if (cached !== null) {
        return { repository: cached, scanned: false };
      }
    }

    const outcome = this.sources.extract();

    if (outcome.status !== "finished") {
      throw this.failureOf(outcome, root);
    }

    const repository = this.readAll(root, detected);

    if (repository === null || repository.extractions.length === 0) {
      throw new InvalidRequest([
        `recognizer scan wrote no scan for ${root.value}`,
      ]);
    }

    return { repository, scanned: true };
  }
}
