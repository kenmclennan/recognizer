import { appStateCases } from "./app-state-cases.js";
import type { AppStateSubject } from "./app-state-subject.js";

export function recentViewsCases(
  title: string,
  make: () => AppStateSubject<{
    load(): unknown;
    store(value: Record<string, string[]>): void;
  }>,
): void {
  appStateCases(title, make, { "/one": ["a"] }, { "/two": ["b", "c"] });
}
