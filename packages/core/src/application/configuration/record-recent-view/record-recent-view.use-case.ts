import type { RecentViewsRepository } from "../../../domain/configuration/recent-views.repository.js";
import type { RecordRecentView } from "./record-recent-view.port.js";

export class RecordRecentViewUseCase implements RecordRecentView {
  constructor(private readonly repository: RecentViewsRepository) {}

  execute(folder: string, name: string): void {
    this.repository.store(this.repository.load().recorded(folder, name));
  }
}
