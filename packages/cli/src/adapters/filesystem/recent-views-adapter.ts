import type { RecentViewsRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";

export class RecentViewsAdapter implements RecentViewsRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "recent-views.json");
  }

  load(): unknown {
    return this.file.load();
  }

  store(value: Record<string, string[]>): void {
    this.file.store(value);
  }
}
