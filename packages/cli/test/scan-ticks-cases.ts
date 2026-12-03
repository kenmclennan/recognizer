import type { StoredTicks } from "@recognizer/core";
import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export const TICKS: StoredTicks = {
  describe: true,
  ticked: ["a"],
  only_view: false,
  suites: {},
  folds: [],
};

type TicksByFolder = Record<string, StoredTicks>;

export function scanTicksCases<Ticks extends { json(): TicksByFolder }>(
  title: string,
  make: () => AppStateSubject<{
    load(): Ticks;
    store(ticks: Ticks): void;
  }>,
  of: (byFolder: TicksByFolder) => Ticks,
): void {
  appStateCases(
    title,
    () => {
      const subject = make();

      return {
        ...subject,
        repository: {
          load: () => subject.repository.load().json(),
          store: (byFolder: TicksByFolder) =>
            subject.repository.store(of(byFolder)),
        },
      };
    },
    {
      first: { "/repo": TICKS },
      second: { "/other": { ...TICKS, describe: false } },
      empty: {},
      malformed: { "/repo": TICKS, "/other": { ticked: [] } },
    },
  );
}
