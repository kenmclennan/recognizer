import type { RecentViewsRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { loadAppStateFile, storeAppStateFile } from "./app-state-file.js";

export class RecentViewsAdapter implements RecentViewsRepository {
  constructor(private readonly io: Io) {}

  load(): unknown {
    return loadAppStateFile(this.io, "recent-views.json");
  }

  store(value: Record<string, string[]>): void {
    storeAppStateFile(this.io, "recent-views.json", value);
  }
}
