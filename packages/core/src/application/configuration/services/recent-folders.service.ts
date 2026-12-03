import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFolders } from "../../../domain/configuration/recent-folders.value-object.js";

export const RECENT_FOLDER_LIMIT = RecentFolders.LIMIT;

export class RecentFoldersService {
  constructor(private readonly repository: RecentFoldersRepository) {}

  recentFolders(): string[] {
    return this.held().list();
  }

  recordRecentFolder(folder: string): string[] {
    return this.stored(this.held().recorded(folder));
  }

  forgetRecentFolder(folder: string): string[] {
    return this.stored(this.held().forgotten(folder));
  }

  clearRecentFolders(): string[] {
    return this.stored(RecentFolders.of([]));
  }

  private held(): RecentFolders {
    return RecentFolders.loaded(this.repository.load());
  }

  private stored(folders: RecentFolders): string[] {
    this.repository.store(folders);

    return folders.list();
  }
}
