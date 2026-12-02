import { readScanTicks, type StoredTicks } from "@recognizer/core";
import { describe, expect, it } from "vitest";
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

export function scanTicksLegacyCases(
  title: string,
  make: () => AppStateSubject<{
    load(): unknown;
    store(value: Record<string, StoredTicks>): void;
  }>,
): void {
  describe(`${title} legacy analysis key`, () => {
    const stored = (over: Partial<StoredTicks>): StoredTicks => ({
      ...TICKS,
      ...over,
    });

    it("a stored analysis false reads the structure sensor unticked", () => {
      const { repository } = make();

      repository.store({
        "/repo": stored({ analysis: false, ticked: ["structure", "crap"] }),
      });

      expect(readScanTicks(repository, "/repo")).toMatchObject({
        analysis: false,
        ticked: ["crap"],
      });
    });

    it("a stored record with no analysis key reads ticked as stored", () => {
      const { repository } = make();
      const { analysis: _dropped, ...bare } = TICKS;

      repository.store({ "/repo": { ...bare, ticked: ["structure", "crap"] } });

      expect(readScanTicks(repository, "/repo")).toMatchObject({
        analysis: true,
        ticked: ["structure", "crap"],
      });
    });
  });
}
