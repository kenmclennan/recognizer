import { describe, expect, it } from "vitest";
import { RECENT_FOLDER_LIMIT, RecentFoldersService } from "../../src/index.js";
import { FakeRecentFolders } from "../fakes/fake-recent-folders.js";

describe("recent folders", () => {
  it("an opened folder goes first", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b"]);

    expect(new RecentFoldersService(fake).recordRecentFolder("/c")).toEqual([
      "/c",
      "/a",
      "/b",
    ]);
    expect(fake.value).toEqual(["/c", "/a", "/b"]);
  });

  it("reopening a folder moves it first without a duplicate", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(new RecentFoldersService(fake).recordRecentFolder("/c")).toEqual([
      "/c",
      "/a",
      "/b",
    ]);
  });

  it("the list holds the last ten", () => {
    const nine = Array.from({ length: 9 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(nine);

    expect(
      new RecentFoldersService(fake).recordRecentFolder("/new"),
    ).toHaveLength(RECENT_FOLDER_LIMIT);

    const eleventh = new RecentFoldersService(fake).recordRecentFolder(
      "/eleventh",
    );

    expect(eleventh).toHaveLength(RECENT_FOLDER_LIMIT);
    expect(eleventh[0]).toBe("/eleventh");
    expect(eleventh).not.toContain("/f8");
  });

  it("forgetting drops only that folder", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(new RecentFoldersService(fake).forgetRecentFolder("/b")).toEqual([
      "/a",
      "/c",
    ]);
    expect(fake.value).toEqual(["/a", "/c"]);
  });

  it("clearing stores an empty list", () => {
    const fake = FakeRecentFolders.holding(["/a"]);

    expect(new RecentFoldersService(fake).clearRecentFolders()).toEqual([]);
    expect(fake.value).toEqual([]);
    expect(fake.stores).toBe(1);
  });

  it("a stored list with duplicates and excess is normalised on read", () => {
    const many = Array.from({ length: 12 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(["/a", "/a", "/b", ...many]);

    expect(new RecentFoldersService(fake).recentFolders()).toEqual([
      "/a",
      "/b",
      ...many.slice(0, 8),
    ]);
    expect(fake.stores).toBe(0);
  });

  it("a missing list reads as empty", () => {
    expect(
      new RecentFoldersService(new FakeRecentFolders()).recentFolders(),
    ).toEqual([]);
  });

  it("an unreadable list fails to read and is not replaced on record", () => {
    const fake = new FakeRecentFolders();

    fake.place("not json");

    expect(() => new RecentFoldersService(fake).recentFolders()).toThrow(
      "not valid JSON",
    );
    expect(() =>
      new RecentFoldersService(fake).recordRecentFolder("/a"),
    ).toThrow("not valid JSON");
    expect(fake.text).toBe("not json");
    expect(fake.stores).toBe(0);
  });

  it("one bad element fails the read and is not replaced on record while a clean list with repeats reads deduped", () => {
    const bad = FakeRecentFolders.holding(["/a", "/a", 3]);

    expect(() => new RecentFoldersService(bad).recentFolders()).toThrow(
      "in the wrong form",
    );
    expect(() =>
      new RecentFoldersService(bad).recordRecentFolder("/b"),
    ).toThrow("in the wrong form");
    expect(bad.stores).toBe(0);
    expect(
      new RecentFoldersService(
        FakeRecentFolders.holding(["/a", "/a", "/b"]),
      ).recentFolders(),
    ).toEqual(["/a", "/b"]);
  });
});
