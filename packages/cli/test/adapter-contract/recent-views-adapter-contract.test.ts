import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RecentViews } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { RecentViews as CoreRecentViews } from "../../../core/src/index.js";
import { FakeRecentViews } from "../../../core/test/fakes/fake-recent-views.js";
import { RecentViewsAdapter } from "../../src/adapters/filesystem/recent-views-adapter.js";
import { ioOver } from "../app-settings-subject.js";
import { realAppStateSubject } from "../app-state-subject.js";
import { recentViewsCases } from "../recent-views-cases.js";

const views = (lists: Record<string, string[]>) =>
  RecentViews.fromJson(lists) ?? RecentViews.empty();

recentViewsCases(
  "RecentViews contract (fake)",
  () => {
    const fake = new FakeRecentViews();

    return {
      repository: fake,
      place: (text) => fake.place(text),
      text: () =>
        fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
      leftovers: () => [],
    };
  },
  (lists) => CoreRecentViews.fromJson(lists) ?? CoreRecentViews.empty(),
);

recentViewsCases(
  "RecentViews contract (real adapter)",
  () =>
    realAppStateSubject(
      "recent-views.json",
      (io) => new RecentViewsAdapter(io),
    ),
  (lists) => views(lists),
);

describe("RecentViews contract (real adapter) file", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realAppStateSubject(
      "recent-views.json",
      (io) => new RecentViewsAdapter(io),
    );

    expect(existsSync(subject.folder)).toBe(false);

    subject.repository.store(views({ "/one": ["a"] }));

    expect(
      JSON.parse(
        readFileSync(join(subject.folder, "recent-views.json"), "utf8"),
      ),
    ).toEqual({ "/one": ["a"] });
  });

  it("the file is recent-views.json in the app config folder", () => {
    const subject = realAppStateSubject(
      "recent-views.json",
      (io) => new RecentViewsAdapter(io),
    );

    subject.repository.store(views({ "/one": ["a"] }));

    expect(
      readFileSync(join(subject.folder, "recent-views.json"), "utf8"),
    ).toBe(`${JSON.stringify({ "/one": ["a"] }, null, 2)}\n`);
  });

  it("the file is under HOME's Application Support folder when no override is set", () => {
    const written: string[] = [];
    const io = {
      ...ioOver(undefined, "/home/someone"),
      exists: () => false,
      writeFile: (path: string) => {
        written.push(path);
      },
      rename: (_from: string, to: string) => {
        written.push(to);
      },
      pid: () => 1,
    };

    new RecentViewsAdapter(io).store(views({ "/two": ["b", "c"] }));

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/recent-views.json",
    );
  });
});
