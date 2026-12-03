import type { RecentFolders, RecentFoldersRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";

export class RecentFoldersAdapter implements RecentFoldersRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "recent.json");
  }

  load(): unknown {
    return this.file.load();
  }

  store(folders: RecentFolders): void {
    this.file.store(folders.list());
  }
}
