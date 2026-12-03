import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import { RecentFolders } from "../../../domain/configuration/recent-folders.value-object.js";
import type { ClearRecentFolders } from "./clear-recent-folders.port.js";

export class ClearRecentFoldersUseCase implements ClearRecentFolders {
  constructor(private readonly repository: RecentFoldersRepository) {}

  execute(): string[] {
    const folders = RecentFolders.none();

    this.repository.store(folders);

    return folders.list();
  }
}
