import type { RecentFoldersRepository } from "../../domain/configuration/recent-folders-repository.js";

export const RECENT_FOLDER_LIMIT = 10;

export function recentFolders(repository: RecentFoldersRepository): string[] {
  const loaded = repository.load();

  if (
    !Array.isArray(loaded) ||
    !loaded.every((entry) => typeof entry === "string")
  ) {
    return [];
  }

  return [...new Set(loaded as string[])].slice(0, RECENT_FOLDER_LIMIT);
}

export function recordRecentFolder(
  repository: RecentFoldersRepository,
  folder: string,
): string[] {
  const next = [
    folder,
    ...recentFolders(repository).filter((entry) => entry !== folder),
  ].slice(0, RECENT_FOLDER_LIMIT);

  repository.store(next);

  return next;
}

export function forgetRecentFolder(
  repository: RecentFoldersRepository,
  folder: string,
): string[] {
  const next = recentFolders(repository).filter((entry) => entry !== folder);

  repository.store(next);

  return next;
}

export function clearRecentFolders(
  repository: RecentFoldersRepository,
): string[] {
  repository.store([]);

  return [];
}
