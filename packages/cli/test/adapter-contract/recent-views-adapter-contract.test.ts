import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FakeRecentViews } from "../../../core/test/fakes/fake-recent-views.js";
import { RecentViewsAdapter } from "../../src/adapters/filesystem/recent-views-adapter.js";
import { ioOver } from "../app-settings-subject.js";
import { realAppStateSubject } from "../app-state-subject.js";
import { recentViewsCases } from "../recent-views-cases.js";

recentViewsCases("RecentViews contract (fake)", () => {
  const fake = new FakeRecentViews();

  return {
    repository: fake,
    place: (text) => fake.place(text),
    text: () =>
      fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
    leftovers: () => [],
  };
});

recentViewsCases("RecentViews contract (real adapter)", () =>
  realAppStateSubject("recent-views.json", (io) => new RecentViewsAdapter(io)),
);

describe("RecentViews contract (real adapter) file", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realAppStateSubject(
      "recent-views.json",
      (io) => new RecentViewsAdapter(io),
    );

    expect(existsSync(subject.folder)).toBe(false);

    subject.repository.store({ "/one": ["a"] });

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

    subject.repository.store({ "/one": ["a"] });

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

    new RecentViewsAdapter(io).store({ "/two": ["b", "c"] });

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/recent-views.json",
    );
  });
});
