import { describe, expect, it } from "vitest";
import {
  Finding,
  findingGroupKey,
  type GroupedFinding,
  groupsOf,
  kindLabel,
  NO_PUBLISHED_GROUPS,
  ownerOf,
  type PublishedFindingGroup,
  type PublishedFindingGroups,
  publishedGroupFor,
  withEmptyGroups,
} from "../../src/index.js";

describe("findingGroupKey", () => {
  it.each([
    ["crap", "kind:crap"],
    ["mutation", "kind:mutation"],
    ["other.<metric>", "kind:other"],
    ["a.b.<c>.d", "kind:a.b"],
    ["<x>", "kind:"],
  ])("reads %s as %s", (pattern, key) => {
    expect(findingGroupKey(pattern)).toBe(key);
  });
});

const HELP = { means: "m", todo: "t" };

const GROUPS: PublishedFindingGroup[] = [
  {
    key: "kind:beta",
    name: "Beta things",
    help: HELP,
    sensor: "one",
    pattern: "beta",
  },
  {
    key: "kind:other",
    name: "Other",
    help: HELP,
    sensor: "two",
    pattern: "other.<metric>",
  },
  {
    key: "kind:alpha",
    name: "Alpha things",
    help: HELP,
    sensor: "one",
    pattern: "alpha",
  },
  {
    key: "kind:other",
    name: "Other",
    help: HELP,
    sensor: "three",
    pattern: "other.<metric>.<x>",
  },
];

const PUBLISHED: PublishedFindingGroups = { groups: GROUPS };

function row(
  id: string,
  kind: string,
  severity: "violation" | "warning" = "warning",
  reported: { sensor: string } | null = null,
): GroupedFinding {
  return {
    kind,
    sensor: reported?.sensor ?? "one",
    reported: reported !== null,
    record: Finding.stored({
      id,
      kind,
      severity,
      principle: "p",
      summary: id,
      files: [`${id}.py`],
    }),
  };
}

const MIXED = [
  row("z", "zeta"),
  row("ap", "apple"),
  row("al", "alpha"),
  row("be", "beta"),
  row("oc", "other.churn"),
  row("oe", "other."),
  row("r1", "thing", "violation", { sensor: "zed" }),
  row("r2", "thing", "warning", { sensor: "abe" }),
];

describe("groupsOf", () => {
  it("puts a reported finding in a report group named by its sensor, with no help", () => {
    const groups = groupsOf(
      [row("r", "thing", "warning", { sensor: "zed" })],
      PUBLISHED,
    );

    expect(groups.map(({ key, name, help }) => ({ key, name, help }))).toEqual([
      { key: "report:zed", name: "zed", help: null },
    ]);
  });

  it("orders published groups in published order, then reports in finding order, then the rest by name", () => {
    expect(groupsOf(MIXED, PUBLISHED).map((g) => g.key)).toEqual([
      "kind:beta",
      "kind:other",
      "kind:alpha",
      "report:zed",
      "report:abe",
      "kind:apple",
      "kind:other.",
      "kind:zeta",
    ]);
  });

  it("gives an unpublished kind its kind key and label with no help", () => {
    const groups = groupsOf(MIXED, PUBLISHED);
    const byKey = (key: string) => groups.find((g) => g.key === key);

    expect(byKey("kind:apple")).toMatchObject({ name: "Apple", help: null });
    expect(byKey("kind:other.")).toMatchObject({ name: "Other.", help: null });
    expect(byKey("kind:other")?.help).toEqual(HELP);
    expect(byKey("kind:other")?.rows.map((one) => one.record.id)).toEqual([
      "oc",
    ]);
  });

  it("rolls a group's severity up to violation and orders its rows by compareFindings", () => {
    const groups = groupsOf([
      row("c2", "cycle", "warning"),
      row("c1", "cycle", "violation"),
      row("h", "orphan", "warning"),
    ]);

    expect(
      groups.map((g) => ({
        key: g.key,
        severity: g.severity,
        rows: g.rows.map((one) => one.record.id),
      })),
    ).toEqual([
      { key: "kind:cycle", severity: "violation", rows: ["c1", "c2"] },
      { key: "kind:orphan", severity: "warning", rows: ["h"] },
    ]);
  });
});

describe("withEmptyGroups", () => {
  it("adds an empty group for each published group whose sensor has not run, once per key, in published order", () => {
    const groups = groupsOf([row("al", "alpha")], PUBLISHED);
    const shape = (noneYet: (sensor: string) => boolean) =>
      withEmptyGroups(groups, noneYet, PUBLISHED).map((g) => ({
        key: g.key,
        rows: g.rows.length,
      }));

    expect(shape((sensor) => sensor === "two" || sensor === "three")).toEqual([
      { key: "kind:other", rows: 0 },
      { key: "kind:alpha", rows: 1 },
    ]);
    expect(shape(() => true).map((g) => g.key)).toEqual([
      "kind:beta",
      "kind:other",
      "kind:alpha",
    ]);
    expect(shape((sensor) => sensor === "three").map((g) => g.key)).toEqual([
      "kind:alpha",
    ]);
  });

  it("adds nothing when every sensor has run", () => {
    const groups = groupsOf([row("al", "alpha")], PUBLISHED);

    expect(groups).toHaveLength(1);
    expect(withEmptyGroups(groups, () => false, PUBLISHED)).toEqual(groups);
    expect(withEmptyGroups([], () => true, NO_PUBLISHED_GROUPS)).toEqual([]);
  });
});

describe("ownerOf", () => {
  it("names the sensor that publishes a key and no one for another key", () => {
    expect(ownerOf(PUBLISHED, "kind:beta")).toBe("one");
    expect(ownerOf(PUBLISHED, "kind:other")).toBe("two");
    expect(ownerOf(PUBLISHED, "kind:zeta")).toBeUndefined();
    expect(ownerOf(NO_PUBLISHED_GROUPS, "kind:beta")).toBeUndefined();
  });
});

describe("publishedGroupFor", () => {
  it("takes the first group whose pattern binds every placeholder to a non-empty segment", () => {
    expect(
      ["other.churn", "other.", "other", "other.a.b"].map(
        (kind) => publishedGroupFor(GROUPS, kind)?.sensor,
      ),
    ).toEqual(["two", undefined, undefined, "three"]);
  });
});

describe("kindLabel", () => {
  it.each([
    ["rule-violation", "Rule violation"],
    ["unused_exports", "Unused exports"],
    ["flaky_thing", "Flaky thing"],
    ["--", "--"],
    ["", ""],
  ])("reads %s as %s", (kind, label) => {
    expect(kindLabel(kind)).toBe(label);
  });
});
