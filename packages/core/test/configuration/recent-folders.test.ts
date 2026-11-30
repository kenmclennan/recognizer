import { describe, expect, it } from "vitest";
import {
  clearRecentFolders,
  forgetRecentFolder,
  RECENT_FOLDER_LIMIT,
  recentFolders,
  recordRecentFolder,
} from "../../src/index.js";
import { FakeRecentFolders } from "../fakes/fake-recent-folders.js";

describe("recent folders", () => {
  it("an opened folder goes first", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b"]);

    expect(recordRecentFolder(fake, "/c")).toEqual(["/c", "/a", "/b"]);
    expect(fake.value).toEqual(["/c", "/a", "/b"]);
  });

  it("reopening a folder moves it first without a duplicate", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(recordRecentFolder(fake, "/c")).toEqual(["/c", "/a", "/b"]);
  });

  it("the list holds the last ten", () => {
    const nine = Array.from({ length: 9 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(nine);

    expect(recordRecentFolder(fake, "/new")).toHaveLength(RECENT_FOLDER_LIMIT);

    const eleventh = recordRecentFolder(fake, "/eleventh");

    expect(eleventh).toHaveLength(RECENT_FOLDER_LIMIT);
    expect(eleventh[0]).toBe("/eleventh");
    expect(eleventh).not.toContain("/f8");
  });

  it("forgetting drops only that folder", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(forgetRecentFolder(fake, "/b")).toEqual(["/a", "/c"]);
    expect(fake.value).toEqual(["/a", "/c"]);
  });

  it("clearing stores an empty list", () => {
    const fake = FakeRecentFolders.holding(["/a"]);

    expect(clearRecentFolders(fake)).toEqual([]);
    expect(fake.value).toEqual([]);
    expect(fake.stores).toBe(1);
  });

  it("a stored list with duplicates and excess is normalised on read", () => {
    const many = Array.from({ length: 12 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(["/a", "/a", "/b", ...many]);

    expect(recentFolders(fake)).toEqual(["/a", "/b", ...many.slice(0, 8)]);
    expect(fake.stores).toBe(0);
  });

  it("a missing list reads as empty", () => {
    expect(recentFolders(new FakeRecentFolders())).toEqual([]);
  });

  it("an unreadable list reads as empty", () => {
    const fake = new FakeRecentFolders();

    fake.place("not json");

    expect(recentFolders(fake)).toEqual([]);
  });

  it("one bad element empties the list while a clean list with repeats reads deduped", () => {
    expect(recentFolders(FakeRecentFolders.holding(["/a", "/a", 3]))).toEqual(
      [],
    );
    expect(
      recentFolders(FakeRecentFolders.holding(["/a", "/a", "/b"])),
    ).toEqual(["/a", "/b"]);
  });
});
