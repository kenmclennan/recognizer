import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFoldersService } from "../services/recent-folders.service.js";
import type { ClearRecentFolders } from "./clear-recent-folders.port.js";

export class ClearRecentFoldersUseCase implements ClearRecentFolders {
  private readonly folders: RecentFoldersService;

  constructor(repository: RecentFoldersRepository) {
    this.folders = new RecentFoldersService(repository);
  }

  execute(): string[] {
    return this.folders.clearRecentFolders();
  }
}
