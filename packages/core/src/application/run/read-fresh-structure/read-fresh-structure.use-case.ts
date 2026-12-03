import { Repository } from "../../../domain/repository.js";
import type { ScanOutcome } from "../../../domain/run/scan-outcome.value-object.js";
import { InvalidRequest } from "../../../domain/run/scan-request.value-object.js";
import type {
  FreshStructure,
  ReadFreshStructure,
} from "./read-fresh-structure.port.js";

export interface FreshSources {
  isDirectory(root: string): boolean;
  validateConfig(root: string): void;
  detect(root: string): string[];
  readCached(root: string, language: string): Repository | null;
  currentScans(root: string, languages: string[]): Repository | null;
  extract(): ScanOutcome;
}

export class ReadFreshStructureUseCase implements ReadFreshStructure {
  constructor(private readonly sources: FreshSources) {}

  private readAll(root: string, languages: string[]): Repository | null {
    const parts = languages.map((language) =>
      this.sources.readCached(root, language),
    );

    return parts.every((part) => part !== null)
      ? Repository.join(parts as Repository[])
      : null;
  }

  private failureOf(outcome: ScanOutcome, root: string): unknown {
    if (outcome.status === "failed" && outcome.reason === "invalid-request") {
      return new InvalidRequest(outcome.messages);
    }

    if (outcome.status === "failed" && outcome.reason === "crashed") {
      return outcome.error ?? new Error("scan crashed");
    }

    return new InvalidRequest([`recognizer scan failed in ${root}`]);
  }

  fresh(root: string): FreshStructure {
    if (!this.sources.isDirectory(root)) {
      throw new InvalidRequest([`repository is not a directory: ${root}`]);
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
      throw new InvalidRequest([`recognizer scan wrote no scan for ${root}`]);
    }

    return { repository, scanned: true };
  }
}
