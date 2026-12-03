import type { RecentViewsRepository } from "../../../domain/configuration/recent-views.repository.js";
import { RecentViews } from "../../../domain/configuration/recent-views.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";

export const RECENT_VIEW_LIMIT = RecentViews.LIMIT;

export class RecentViewsService {
  constructor(private readonly repository: RecentViewsRepository) {}

  readRecentViews(folder: string): string[] {
    return this.repository.load().of(folder);
  }

  recordRecentView(folder: string, name: string): void {
    if (!ViewName.isValid(name)) {
      throw new InvalidRequest([
        `${JSON.stringify(name)} is not a valid view name`,
      ]);
    }

    this.repository.store(this.repository.load().recorded(folder, name));
  }
}
