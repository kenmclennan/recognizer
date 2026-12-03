import type { RecentViews } from "./recent-views.value-object.js";

export interface RecentViewsRepository {
  load(): RecentViews;
  store(views: RecentViews): void;
}
