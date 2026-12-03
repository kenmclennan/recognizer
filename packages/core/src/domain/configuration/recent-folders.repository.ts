import type { RecentFolders } from "./recent-folders.value-object.js";

export interface RecentFoldersRepository {
  load(): RecentFolders;
  store(folders: RecentFolders): void;
}
