import type { RecentFoldersRepository } from "../../../domain/configuration/recent-folders.repository.js";
import type { RecordRecentFolder } from "./record-recent-folder.port.js";

export class RecordRecentFolderUseCase implements RecordRecentFolder {
  constructor(private readonly repository: RecentFoldersRepository) {}

  execute(folder: string): string[] {
    const folders = this.repository.load().recorded(folder);

    this.repository.store(folders);

    return folders.list();
  }
}
