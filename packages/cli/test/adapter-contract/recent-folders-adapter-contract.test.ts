import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RecentFolders } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { RecentFolders as CoreRecentFolders } from "../../../core/src/index.js";
import { FakeRecentFolders } from "../../../core/test/fakes/fake-recent-folders.js";
import { RecentFoldersAdapter } from "../../src/adapters/filesystem/recent-folders-adapter.js";
import { ioOver } from "../app-settings-subject.js";
import { realAppStateSubject } from "../app-state-subject.js";
import { recentFoldersCases } from "../recent-folders-cases.js";

recentFoldersCases(
  "RecentFolders contract (fake)",
  () => {
    const fake = new FakeRecentFolders();

    return {
      repository: fake,
      place: (text) => fake.place(text),
      text: () =>
        fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
      leftovers: () => [],
    };
  },
  (folders) => CoreRecentFolders.of(folders),
);

recentFoldersCases(
  "RecentFolders contract (real adapter)",
  () =>
    realAppStateSubject("recent.json", (io) => new RecentFoldersAdapter(io)),
  (folders) => RecentFolders.of(folders),
);

describe("RecentFolders contract (real adapter) file", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realAppStateSubject(
      "recent.json",
      (io) => new RecentFoldersAdapter(io),
    );

    expect(existsSync(subject.folder)).toBe(false);

    subject.repository.store(RecentFolders.of(["/a"]));

    expect(
      JSON.parse(readFileSync(join(subject.folder, "recent.json"), "utf8")),
    ).toEqual(["/a"]);
  });

  it("the file is recent.json in the app config folder", () => {
    const subject = realAppStateSubject(
      "recent.json",
      (io) => new RecentFoldersAdapter(io),
    );

    subject.repository.store(RecentFolders.of(["/a"]));

    expect(readFileSync(join(subject.folder, "recent.json"), "utf8")).toBe(
      `${JSON.stringify(["/a"], null, 2)}\n`,
    );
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

    new RecentFoldersAdapter(io).store(RecentFolders.of(["/b", "/c"]));

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/recent.json",
    );
  });
});
