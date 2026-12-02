import { ScanSeeding } from "../../../domain/history/scan-seeding.entity.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class ScanSeedingService {
  private readonly seeding = new ScanSeeding();

  constructor(private readonly attempt: (root: string) => Promise<boolean>) {}

  async seed(root: string): Promise<boolean> {
    const seeded = await this.attempt(root);

    this.seeding.record(RepositoryRoot.of(root), seeded);

    return seeded;
  }

  async watched(root: string): Promise<boolean> {
    if (!this.seeding.offer(RepositoryRoot.of(root))) {
      return false;
    }

    return this.seed(root);
  }

  retryable(watched: (root: string) => boolean): string[] {
    return this.seeding
      .due((root) => watched(root.value))
      .map((root) => root.value);
  }
}
