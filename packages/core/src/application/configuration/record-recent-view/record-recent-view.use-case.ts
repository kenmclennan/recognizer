import type { RecentViewsRepository } from "../../../domain/configuration/recent-views.repository.js";
import { RecentViewsService } from "../services/recent-views.service.js";
import type { RecordRecentView } from "./record-recent-view.port.js";

export class RecordRecentViewUseCase implements RecordRecentView {
  private readonly views: RecentViewsService;

  constructor(repository: RecentViewsRepository) {
    this.views = new RecentViewsService(repository);
  }

  execute(folder: string, name: string): void {
    this.views.recordRecentView(folder, name);
  }
}
