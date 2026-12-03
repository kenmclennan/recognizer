import { RecentViews, type RecentViewsRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";

export class RecentViewsAdapter implements RecentViewsRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "recent-views.json");
  }

  load(): RecentViews {
    return this.file.loadAs(
      (json) => RecentViews.fromJson(json),
      RecentViews.empty(),
    );
  }

  store(views: RecentViews): void {
    this.file.store(views.json());
  }
}
