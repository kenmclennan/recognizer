import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import type { ListRecentFolders } from "./list-recent-folders.port.js";

export class ListRecentFoldersUseCase implements ListRecentFolders {
  constructor(private readonly repository: RecentFoldersRepository) {}

  execute(): string[] {
    return this.repository.load().list();
  }
}
