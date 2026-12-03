import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export function recentFoldersCases<Folders extends { list(): string[] }>(
  title: string,
  make: () => AppStateSubject<{
    load(): Folders;
    store(folders: Folders): void;
  }>,
  of: (folders: string[]) => Folders,
): void {
  appStateCases(
    title,
    () => {
      const subject = make();

      return {
        ...subject,
        repository: {
          load: () => subject.repository.load().list(),
          store: (folders: string[]) => subject.repository.store(of(folders)),
        },
      };
    },
    { first: ["/a"], second: ["/b", "/c"], empty: [], malformed: ["/a", 3] },
  );
}
