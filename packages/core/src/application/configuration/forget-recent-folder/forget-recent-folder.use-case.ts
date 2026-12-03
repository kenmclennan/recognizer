import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import type { ForgetRecentFolder } from "./forget-recent-folder.port.js";

export class ForgetRecentFolderUseCase implements ForgetRecentFolder {
  constructor(private readonly repository: RecentFoldersRepository) {}

  execute(folder: string): string[] {
    const folders = this.repository.load().forgotten(folder);

    this.repository.store(folders);

    return folders.list();
  }
}
