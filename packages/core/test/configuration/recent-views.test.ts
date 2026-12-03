import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  RECENT_VIEW_LIMIT,
  RecentViewsService,
} from "../../src/index.js";
import { FakeRecentViews } from "../fakes/fake-recent-views.js";

describe("recent views", () => {
  it("a view name that is not valid is refused and nothing is stored", () => {
    const fake = FakeRecentViews.holding({ "/one": ["a"] });

    expect(() =>
      new RecentViewsService(fake).recordRecentView("/one", "bad name"),
    ).toThrow(InvalidRequest);
    expect(() =>
      new RecentViewsService(fake).recordRecentView("/one", "bad name"),
    ).toThrow('"bad name" is not a valid view name');
    expect(fake.value).not.toBeNull();
    expect(fake.value).toEqual({ "/one": ["a"] });
    expect(fake.stores).toBe(0);
  });

  it("the views list holds exactly five", () => {
    const four = FakeRecentViews.holding({ "/one": ["a", "b", "c", "d"] });

    new RecentViewsService(four).recordRecentView("/one", "e");

    expect(new RecentViewsService(four).readRecentViews("/one")).toEqual([
      "e",
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(new RecentViewsService(four).readRecentViews("/one")).toHaveLength(
      RECENT_VIEW_LIMIT,
    );

    new RecentViewsService(four).recordRecentView("/one", "f");

    expect(new RecentViewsService(four).readRecentViews("/one")).toEqual([
      "f",
      "e",
      "a",
      "b",
      "c",
    ]);
  });

  it("recording a view again moves it first and keys by folder", () => {
    const fake = new FakeRecentViews();

    new RecentViewsService(fake).recordRecentView("/two", "x");
    new RecentViewsService(fake).recordRecentView("/one", "a");
    new RecentViewsService(fake).recordRecentView("/one", "b");
    new RecentViewsService(fake).recordRecentView("/one", "a");

    expect(new RecentViewsService(fake).readRecentViews("/one")).toEqual([
      "a",
      "b",
    ]);
    expect(new RecentViewsService(fake).readRecentViews("/two")).toEqual(["x"]);
    expect(Object.keys(fake.value as object)).toEqual(["/one", "/two"]);
  });

  it("an unreadable views file fails to read and is not replaced on record", () => {
    const fake = new FakeRecentViews();

    fake.place("not json");

    expect(() => new RecentViewsService(fake).readRecentViews("/one")).toThrow(
      "not valid JSON",
    );
    expect(() =>
      new RecentViewsService(fake).recordRecentView("/one", "a"),
    ).toThrow("not valid JSON");
    expect(fake.text).toBe("not json");
    expect(fake.stores).toBe(0);
  });

  it("one bad folder entry fails the read and is not replaced on record", () => {
    const bad = FakeRecentViews.holding({ "/one": ["a"], "/two": "x" });

    expect(() => new RecentViewsService(bad).readRecentViews("/one")).toThrow(
      "in the wrong form",
    );
    expect(() =>
      new RecentViewsService(bad).recordRecentView("/one", "b"),
    ).toThrow("in the wrong form");
    expect(bad.stores).toBe(0);
    expect(
      new RecentViewsService(
        FakeRecentViews.holding({ "/one": ["a"], "/two": ["b"] }),
      ).readRecentViews("/one"),
    ).toEqual(["a"]);
  });
});
