import { describe, expect, it } from "vitest";
import {
  ClearRecentFoldersUseCase,
  ForgetRecentFolderUseCase,
  ListRecentFoldersUseCase,
  RecentFolders,
  RecordRecentFolderUseCase,
} from "../../src/index.js";
import { FakeRecentFolders } from "../fakes/fake-recent-folders.js";

describe("recent folders", () => {
  it("an opened folder goes first", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b"]);

    expect(new RecordRecentFolderUseCase(fake).execute("/c")).toEqual([
      "/c",
      "/a",
      "/b",
    ]);
    expect(fake.value).toEqual(["/c", "/a", "/b"]);
  });

  it("reopening a folder moves it first without a duplicate", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(new RecordRecentFolderUseCase(fake).execute("/c")).toEqual([
      "/c",
      "/a",
      "/b",
    ]);
  });

  it("the list holds the last ten", () => {
    const nine = Array.from({ length: 9 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(nine);

    expect(new RecordRecentFolderUseCase(fake).execute("/new")).toHaveLength(
      RecentFolders.LIMIT,
    );

    const eleventh = new RecordRecentFolderUseCase(fake).execute("/eleventh");

    expect(eleventh).toHaveLength(RecentFolders.LIMIT);
    expect(eleventh[0]).toBe("/eleventh");
    expect(eleventh).not.toContain("/f8");
  });

  it("forgetting drops only that folder", () => {
    const fake = FakeRecentFolders.holding(["/a", "/b", "/c"]);

    expect(new ForgetRecentFolderUseCase(fake).execute("/b")).toEqual([
      "/a",
      "/c",
    ]);
    expect(fake.value).toEqual(["/a", "/c"]);
  });

  it("clearing stores an empty list", () => {
    const fake = FakeRecentFolders.holding(["/a"]);

    expect(new ClearRecentFoldersUseCase(fake).execute()).toEqual([]);
    expect(fake.value).toEqual([]);
    expect(fake.stores).toBe(1);
  });

  it("a stored list with duplicates and excess is normalised on read", () => {
    const many = Array.from({ length: 12 }, (_, index) => `/f${index}`);
    const fake = FakeRecentFolders.holding(["/a", "/a", "/b", ...many]);

    expect(new ListRecentFoldersUseCase(fake).execute()).toEqual([
      "/a",
      "/b",
      ...many.slice(0, 8),
    ]);
    expect(fake.stores).toBe(0);
  });

  it("a missing list reads as empty", () => {
    expect(
      new ListRecentFoldersUseCase(new FakeRecentFolders()).execute(),
    ).toEqual([]);
  });

  it("an unreadable list fails to read and is not replaced on record", () => {
    const fake = new FakeRecentFolders();

    fake.place("not json");

    expect(() => new ListRecentFoldersUseCase(fake).execute()).toThrow(
      "not valid JSON",
    );
    expect(() => new RecordRecentFolderUseCase(fake).execute("/a")).toThrow(
      "not valid JSON",
    );
    expect(fake.text).toBe("not json");
    expect(fake.stores).toBe(0);
  });

  it("one bad element fails the read and is not replaced on record while a clean list with repeats reads deduped", () => {
    const bad = FakeRecentFolders.holding(["/a", "/a", 3]);

    expect(() => new ListRecentFoldersUseCase(bad).execute()).toThrow(
      "in the wrong form",
    );
    expect(() => new RecordRecentFolderUseCase(bad).execute("/b")).toThrow(
      "in the wrong form",
    );
    expect(bad.stores).toBe(0);
    expect(
      new ListRecentFoldersUseCase(
        FakeRecentFolders.holding(["/a", "/a", "/b"]),
      ).execute(),
    ).toEqual(["/a", "/b"]);
  });
});
