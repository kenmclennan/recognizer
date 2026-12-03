import { ScanSeeding } from "../../../domain/history/scan-seeding.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class ScanSeedingService {
  private readonly seeding = new ScanSeeding();

  constructor(
    private readonly attempt: (root: RepositoryRoot) => Promise<boolean>,
  ) {}

  async seed(root: RepositoryRoot): Promise<boolean> {
    const seeded = await this.attempt(root);

    this.seeding.record(root, seeded);

    return seeded;
  }

  async watched(root: RepositoryRoot): Promise<boolean> {
    if (!this.seeding.offer(root)) {
      return false;
    }

    return this.seed(root);
  }

  retryable(watched: (root: RepositoryRoot) => boolean): RepositoryRoot[] {
    return this.seeding.due(watched);
  }
}
