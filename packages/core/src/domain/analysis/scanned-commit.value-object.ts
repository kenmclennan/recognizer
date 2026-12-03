import type { Repository } from "../repository.js";

export class ScannedCommit {
  readonly commit: string | null;
  readonly modified: boolean;

  constructor(repository: Repository) {
    const { extractions } = repository;

    this.commit = extractions[0]?.commit ?? null;
    this.modified = extractions.some(
      (extraction) => extraction.modified !== false,
    );
  }
}
