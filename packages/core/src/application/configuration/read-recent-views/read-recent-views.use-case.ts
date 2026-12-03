import type { RecentViewsRepository } from "../../../domain/configuration/recent-views.repository.js";
import type { ReadRecentViews } from "./read-recent-views.port.js";

export class ReadRecentViewsUseCase implements ReadRecentViews {
  constructor(private readonly repository: RecentViewsRepository) {}

  execute(folder: string): string[] {
    return this.repository.load().of(folder);
  }
}
