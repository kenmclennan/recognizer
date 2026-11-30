import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  RECENT_VIEW_LIMIT,
  readRecentViews,
  recordRecentView,
} from "../../src/index.js";
import { FakeRecentViews } from "../fakes/fake-recent-views.js";

describe("recent views", () => {
  it("a view name that is not valid is refused and nothing is stored", () => {
    const fake = FakeRecentViews.holding({ "/one": ["a"] });

    expect(() => recordRecentView(fake, "/one", "bad name")).toThrow(
      InvalidRequest,
    );
    expect(() => recordRecentView(fake, "/one", "bad name")).toThrow(
      '"bad name" is not a valid view name',
    );
    expect(fake.value).not.toBeNull();
    expect(fake.value).toEqual({ "/one": ["a"] });
    expect(fake.stores).toBe(0);
  });

  it("the views list holds exactly five", () => {
    const four = FakeRecentViews.holding({ "/one": ["a", "b", "c", "d"] });

    recordRecentView(four, "/one", "e");

    expect(readRecentViews(four, "/one")).toEqual(["e", "a", "b", "c", "d"]);
    expect(readRecentViews(four, "/one")).toHaveLength(RECENT_VIEW_LIMIT);

    recordRecentView(four, "/one", "f");

    expect(readRecentViews(four, "/one")).toEqual(["f", "e", "a", "b", "c"]);
  });

  it("recording a view again moves it first and keys by folder", () => {
    const fake = new FakeRecentViews();

    recordRecentView(fake, "/two", "x");
    recordRecentView(fake, "/one", "a");
    recordRecentView(fake, "/one", "b");
    recordRecentView(fake, "/one", "a");

    expect(readRecentViews(fake, "/one")).toEqual(["a", "b"]);
    expect(readRecentViews(fake, "/two")).toEqual(["x"]);
    expect(Object.keys(fake.value as object)).toEqual(["/one", "/two"]);
  });

  it("an unreadable views file reads as empty and is replaced on record", () => {
    const fake = new FakeRecentViews();

    fake.place("not json");

    expect(readRecentViews(fake, "/one")).toEqual([]);
    expect(fake.text).toBe("not json");

    recordRecentView(fake, "/one", "a");

    expect(fake.value).toEqual({ "/one": ["a"] });
  });

  it("one bad folder entry reads the whole file as empty", () => {
    expect(
      readRecentViews(
        FakeRecentViews.holding({ "/one": ["a"], "/two": "x" }),
        "/one",
      ),
    ).toEqual([]);
    expect(
      readRecentViews(
        FakeRecentViews.holding({ "/one": ["a"], "/two": ["b"] }),
        "/one",
      ),
    ).toEqual(["a"]);
  });
});
