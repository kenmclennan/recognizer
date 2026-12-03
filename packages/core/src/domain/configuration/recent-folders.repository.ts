import type { RecentFolders } from "./recent-folders.value-object.js";

export interface RecentFoldersRepository {
  load(): unknown;
  store(folders: RecentFolders): void;
}
