import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFoldersService } from "../services/recent-folders.service.js";
import type { ForgetRecentFolder } from "./forget-recent-folder.port.js";

export class ForgetRecentFolderUseCase implements ForgetRecentFolder {
  private readonly folders: RecentFoldersService;

  constructor(repository: RecentFoldersRepository) {
    this.folders = new RecentFoldersService(repository);
  }

  execute(folder: string): string[] {
    return this.folders.forgetRecentFolder(folder);
  }
}
