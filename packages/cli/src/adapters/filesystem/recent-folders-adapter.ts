import type { RecentFoldersRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { loadAppStateFile, storeAppStateFile } from "./app-state-file.js";

export class RecentFoldersAdapter implements RecentFoldersRepository {
  constructor(private readonly io: Io) {}

  load(): unknown {
    return loadAppStateFile(this.io, "recent.json");
  }

  store(value: string[]): void {
    storeAppStateFile(this.io, "recent.json", value);
  }
}
