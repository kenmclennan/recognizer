import type { RecentViewsRepository } from "../../../domain/configuration/recent-views.repository.js";
import { RecentViewsService } from "../services/recent-views.service.js";
import type { ReadRecentViews } from "./read-recent-views.port.js";

export class ReadRecentViewsUseCase implements ReadRecentViews {
  private readonly views: RecentViewsService;

  constructor(repository: RecentViewsRepository) {
    this.views = new RecentViewsService(repository);
  }

  execute(folder: string): string[] {
    return this.views.readRecentViews(folder);
  }
}
