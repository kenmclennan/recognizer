import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";

export const RECENT_FOLDER_LIMIT = 10;

export class RecentFoldersService {
  constructor(private readonly repository: RecentFoldersRepository) {}

  recentFolders(): string[] {
    const loaded = this.repository.load();

    if (
      !Array.isArray(loaded) ||
      !loaded.every((entry) => typeof entry === "string")
    ) {
      return [];
    }

    return [...new Set(loaded as string[])].slice(0, RECENT_FOLDER_LIMIT);
  }

  recordRecentFolder(folder: string): string[] {
    const next = [
      folder,
      ...this.recentFolders().filter((entry) => entry !== folder),
    ].slice(0, RECENT_FOLDER_LIMIT);

    this.repository.store(next);

    return next;
  }

  forgetRecentFolder(folder: string): string[] {
    const next = this.recentFolders().filter((entry) => entry !== folder);

    this.repository.store(next);

    return next;
  }

  clearRecentFolders(): string[] {
    this.repository.store([]);

    return [];
  }
}
