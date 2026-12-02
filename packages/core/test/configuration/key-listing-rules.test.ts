import { describe, expect, it } from "vitest";
import {
  ForbidList,
  KeyLookup,
  ListedValue,
  type PublishedKeys,
  UnlistableName,
} from "../../src/index.js";

function listEntry(name: string, identity: string, shape = "list-entry") {
  return {
    owner: "core",
    segments: [{ literal: name }],
    shape,
    identity,
    description: "",
  };
}

describe("isUnlistableName", () => {
  it("skips a dotted name", () => {
    expect(new UnlistableName().isSatisfiedBy("a.b")).toBe(true);
  });

  it("skips the empty name", () => {
    expect(new UnlistableName().isSatisfiedBy("")).toBe(true);
  });

  it("lists a plain name", () => {
    expect(new UnlistableName().isSatisfiedBy("a")).toBe(false);
  });
});

describe("isForbidList", () => {
  it("is true only for the policy forbid list", () => {
    expect(ForbidList.in("policy").isSatisfiedBy(["forbid"])).toBe(true);
    expect(ForbidList.in("config").isSatisfiedBy(["forbid"])).toBe(false);
    expect(ForbidList.in("policy").isSatisfiedBy(["other"])).toBe(false);
    expect(ForbidList.in("policy").isSatisfiedBy(["forbid", "x"])).toBe(false);
  });
});

describe("renderScalar", () => {
  it("renders strings, numbers and booleans as text", () => {
    expect(ListedValue.ofScalar("a").text()).toBe("a");
    expect(ListedValue.ofScalar(3).text()).toBe("3");
    expect(ListedValue.ofScalar(false).text()).toBe("false");
  });

  it("renders null and undefined as empty", () => {
    expect(ListedValue.ofScalar(null).text()).toBe("");
    expect(ListedValue.ofScalar(undefined).text()).toBe("");
  });
});

describe("renderListItem", () => {
  it("renders a scalar as its text", () => {
    expect(ListedValue.ofItem({ kind: "scalar", value: 4 }).text()).toBe("4");
  });

  it("renders a section as its JSON", () => {
    expect(
      ListedValue.ofItem({
        kind: "section",
        json: () => '{"a":1}',
      }).text(),
    ).toBe('{"a":1}');
  });

  it("renders an empty item as null", () => {
    expect(ListedValue.ofItem({ kind: "empty" }).text()).toBe("null");
  });

  it("renders any other item as empty text", () => {
    expect(ListedValue.ofItem({ kind: "other" }).text()).toBe("");
  });
});

describe("entryNameFor", () => {
  const published = {
    keys: [],
    sections: [
      listEntry("first", "alpha"),
      { ...listEntry("second", "beta"), segments: [{ capture: "n" }] },
    ],
    notAnswering: null,
    subject: "config",
  } as unknown as PublishedKeys;

  it("returns an empty name when the identity text is empty", () => {
    expect(KeyLookup.of(published).entryNameFor(["x"], () => "")).toBe("");
  });

  it("returns an empty name when no published section matches", () => {
    const none = { ...published, sections: [] } as PublishedKeys;

    expect(KeyLookup.of(none).entryNameFor(["x"], () => "name")).toBe("");
  });

  const literal = {
    keys: [],
    sections: [listEntry("first", "alpha"), listEntry("second", "beta")],
    notAnswering: null,
    subject: "config",
  } as unknown as PublishedKeys;

  it("returns the name when the identity text is non-empty and the published section exists", () => {
    expect(KeyLookup.of(literal).entryNameFor([], () => "first")).toBe("first");
  });

  it("skips a list-entry section that fails to resolve and returns the next one's name", () => {
    const names: Record<string, string> = { alpha: "missing", beta: "second" };

    expect(
      KeyLookup.of(literal).entryNameFor(
        [],
        (identity) => names[identity] ?? "",
      ),
    ).toBe("second");
  });

  it("returns an empty name when the section is not a list entry", () => {
    const map = {
      ...published,
      sections: [listEntry("first", "alpha", "map-entry")],
    } as unknown as PublishedKeys;

    expect(KeyLookup.of(map).entryNameFor(["x"], () => "name")).toBe("");
  });
});
