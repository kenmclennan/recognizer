import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

type ViewLists = Record<string, string[]>;

export function recentViewsCases<Views extends { json(): ViewLists }>(
  title: string,
  make: () => AppStateSubject<{
    load(): Views;
    store(views: Views): void;
  }>,
  of: (lists: ViewLists) => Views,
): void {
  appStateCases(
    title,
    () => {
      const subject = make();

      return {
        ...subject,
        repository: {
          load: () => subject.repository.load().json(),
          store: (lists: ViewLists) => subject.repository.store(of(lists)),
        },
      };
    },
    {
      first: { "/one": ["a"] },
      second: { "/two": ["b", "c"] },
      empty: {},
      malformed: { "/one": ["a"], "/two": "x" },
    },
  );
}
