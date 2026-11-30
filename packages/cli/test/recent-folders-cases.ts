import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export function recentFoldersCases(
  title: string,
  make: () => AppStateSubject<{
    load(): unknown;
    store(value: string[]): void;
  }>,
): void {
  appStateCases(title, make, ["/a"], ["/b", "/c"]);
}
