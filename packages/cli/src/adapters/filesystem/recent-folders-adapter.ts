import { RecentFolders, type RecentFoldersRepository } from "@recognizer/core";
import type { Io } from "../../cli.js";
import { AppStateFile } from "./app-state-file.js";

export class RecentFoldersAdapter implements RecentFoldersRepository {
  private readonly file: AppStateFile;

  constructor(io: Io) {
    this.file = new AppStateFile(io, "recent.json");
  }

  load(): RecentFolders {
    return this.file.loadAs(
      (json) => RecentFolders.fromJson(json),
      RecentFolders.of([]),
    );
  }

  store(folders: RecentFolders): void {
    this.file.store(folders.list());
  }
}
