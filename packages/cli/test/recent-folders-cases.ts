import { RecentFolders, type RecentFoldersRepository } from "@recognizer/core";
import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export function recentFoldersCases(
  title: string,
  make: () => AppStateSubject<RecentFoldersRepository>,
): void {
  appStateCases(
    title,
    () => {
      const subject = make();

      return {
        ...subject,
        repository: {
          load: () => subject.repository.load(),
          store: (folders: string[]) =>
            subject.repository.store(RecentFolders.of(folders)),
        },
      };
    },
    ["/a"],
    ["/b", "/c"],
  );
}
