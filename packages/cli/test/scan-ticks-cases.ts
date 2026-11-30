import type { StoredTicks } from "@recognizer/core";
import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export const TICKS: StoredTicks = {
  describe: true,
  analysis: true,
  ticked: ["a"],
  only_view: false,
  suites: {},
  folds: [],
};

export function scanTicksCases(
  title: string,
  make: () => AppStateSubject<{
    load(): unknown;
    store(value: Record<string, StoredTicks>): void;
  }>,
): void {
  appStateCases(
    title,
    make,
    { "/repo": TICKS },
    { "/other": { ...TICKS, describe: false } },
  );
}
