import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFoldersService } from "../services/recent-folders.service.js";
import type { ListRecentFolders } from "./list-recent-folders.port.js";

export class ListRecentFoldersUseCase implements ListRecentFolders {
  private readonly folders: RecentFoldersService;

  constructor(repository: RecentFoldersRepository) {
    this.folders = new RecentFoldersService(repository);
  }

  execute(): string[] {
    return this.folders.recentFolders();
  }
}
