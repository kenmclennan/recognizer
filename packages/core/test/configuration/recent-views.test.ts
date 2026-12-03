import { describe, expect, it } from "vitest";
import {
  InvalidRequest,
  ReadRecentViewsUseCase,
  RecentViews,
  RecordRecentViewUseCase,
} from "../../src/index.js";
import { FakeRecentViews } from "../fakes/fake-recent-views.js";

describe("recent views", () => {
  it("a view name that is not valid is refused and nothing is stored", () => {
    const fake = FakeRecentViews.holding({ "/one": ["a"] });

    expect(() =>
      new RecordRecentViewUseCase(fake).execute("/one", "bad name"),
    ).toThrow(InvalidRequest);
    expect(() =>
      new RecordRecentViewUseCase(fake).execute("/one", "bad name"),
    ).toThrow('"bad name" is not a valid view name');
    expect(fake.value).not.toBeNull();
    expect(fake.value).toEqual({ "/one": ["a"] });
    expect(fake.stores).toBe(0);
  });

  it("the views list holds exactly five", () => {
    const four = FakeRecentViews.holding({ "/one": ["a", "b", "c", "d"] });

    new RecordRecentViewUseCase(four).execute("/one", "e");

    expect(new ReadRecentViewsUseCase(four).execute("/one")).toEqual([
      "e",
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(new ReadRecentViewsUseCase(four).execute("/one")).toHaveLength(
      RecentViews.LIMIT,
    );

    new RecordRecentViewUseCase(four).execute("/one", "f");

    expect(new ReadRecentViewsUseCase(four).execute("/one")).toEqual([
      "f",
      "e",
      "a",
      "b",
      "c",
    ]);
  });

  it("recording a view again moves it first and keys by folder", () => {
    const fake = new FakeRecentViews();

    new RecordRecentViewUseCase(fake).execute("/two", "x");
    new RecordRecentViewUseCase(fake).execute("/one", "a");
    new RecordRecentViewUseCase(fake).execute("/one", "b");
    new RecordRecentViewUseCase(fake).execute("/one", "a");

    expect(new ReadRecentViewsUseCase(fake).execute("/one")).toEqual([
      "a",
      "b",
    ]);
    expect(new ReadRecentViewsUseCase(fake).execute("/two")).toEqual(["x"]);
    expect(Object.keys(fake.value as object)).toEqual(["/one", "/two"]);
  });

  it("an unreadable views file fails to read and is not replaced on record", () => {
    const fake = new FakeRecentViews();

    fake.place("not json");

    expect(() => new ReadRecentViewsUseCase(fake).execute("/one")).toThrow(
      "not valid JSON",
    );
    expect(() =>
      new RecordRecentViewUseCase(fake).execute("/one", "a"),
    ).toThrow("not valid JSON");
    expect(fake.text).toBe("not json");
    expect(fake.stores).toBe(0);
  });

  it("one bad folder entry fails the read and is not replaced on record", () => {
    const bad = FakeRecentViews.holding({ "/one": ["a"], "/two": "x" });

    expect(() => new ReadRecentViewsUseCase(bad).execute("/one")).toThrow(
      "in the wrong form",
    );
    expect(() => new RecordRecentViewUseCase(bad).execute("/one", "b")).toThrow(
      "in the wrong form",
    );
    expect(bad.stores).toBe(0);
    expect(
      new ReadRecentViewsUseCase(
        FakeRecentViews.holding({ "/one": ["a"], "/two": ["b"] }),
      ).execute("/one"),
    ).toEqual(["a"]);
  });
});
