import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFoldersService } from "../services/recent-folders.service.js";
import type { RecordRecentFolder } from "./record-recent-folder.port.js";

export class RecordRecentFolderUseCase implements RecordRecentFolder {
  private readonly folders: RecentFoldersService;

  constructor(repository: RecentFoldersRepository) {
    this.folders = new RecentFoldersService(repository);
  }

  execute(folder: string): string[] {
    return this.folders.recordRecentFolder(folder);
  }
}
