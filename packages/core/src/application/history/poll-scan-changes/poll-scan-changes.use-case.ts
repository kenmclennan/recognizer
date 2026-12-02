import { ScanBaseline } from "../../../domain/history/scan-baseline.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanFactsService } from "../services/scan-facts.service.js";
import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type {
  PollScanChanges,
  ScanChangesPoll,
} from "./poll-scan-changes.port.js";

export class PollScanChangesUseCase implements PollScanChanges {
  constructor(
    private readonly facts: ScanFactsService,
    private readonly windows: ScanWindowsService,
  ) {}

  async execute(key: string, root: RepositoryRoot): Promise<ScanChangesPoll> {
    const baseline = this.windows.find(key)?.baseline ?? null;

    if (baseline === null) {
      return { changed: false };
    }

    const found = await this.facts.compare(baseline, root);
    const current = this.windows.find(key);

    if (
      current === undefined ||
      current.baseline !== baseline ||
      ScanBaseline.sameChanges(current.published, found)
    ) {
      return { changed: false };
    }

    this.windows.put(key, current.publishing(found));

    return { changed: true, changes: found };
  }
}
