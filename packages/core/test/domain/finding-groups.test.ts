import { describe, expect, it } from "vitest";
import {
  Finding,
  FindingGrouping,
  FindingKind,
  type GroupedFinding,
  KindPattern,
  type PublishedFindingGroup,
  type PublishedFindingGroups,
} from "../../src/index.js";

describe("KindPattern.groupKey", () => {
  it.each([
    ["crap", "kind:crap"],
    ["mutation", "kind:mutation"],
    ["other.<metric>", "kind:other"],
    ["a.b.<c>.d", "kind:a.b"],
    ["<x>", "kind:"],
  ])("reads %s as %s", (pattern, key) => {
    expect(new KindPattern(pattern).groupKey()).toBe(key);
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

const OTHER_ONLY: PublishedFindingGroups = {
  groups: [
    {
      key: "kind:other",
      name: "Other",
      help: HELP,
      sensor: "two",
      pattern: "other.<metric>",
    },
  ],
};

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

describe("FindingGrouping.groupsOf", () => {
  it("puts a reported finding in a report group named by its sensor, with no help", () => {
    const groups = new FindingGrouping(PUBLISHED).groupsOf([
      row("r", "thing", "warning", { sensor: "zed" }),
    ]);

    expect(groups.map(({ key, name, help }) => ({ key, name, help }))).toEqual([
      { key: "report:zed", name: "zed", help: null },
    ]);
  });

  it("orders published groups in published order, then reports in finding order, then the rest by name", () => {
    expect(
      new FindingGrouping(PUBLISHED).groupsOf(MIXED).map((g) => g.key),
    ).toEqual([
      "kind:beta",
      "kind:other",
      "kind:alpha",
      "report:zed",
      "report:abe",
      "unknown:apple",
      "unknown:other.",
      "unknown:zeta",
    ]);
  });

  it("gives an unpublished kind an unknown key and its label with no help", () => {
    const groups = new FindingGrouping(PUBLISHED).groupsOf(MIXED);
    const byKey = (key: string) => groups.find((g) => g.key === key);

    expect(byKey("unknown:apple")).toMatchObject({ name: "Apple", help: null });
    expect(byKey("unknown:other.")).toMatchObject({
      name: "Other.",
      help: null,
    });
    expect(byKey("kind:other")?.help).toEqual(HELP);
    expect(byKey("kind:other")?.rows.map((one) => one.record.id)).toEqual([
      "oc",
    ]);
  });

  it("rolls a group's severity up to violation and orders its rows by FindingOrder", () => {
    const groups = new FindingGrouping().groupsOf([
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
      { key: "unknown:cycle", severity: "violation", rows: ["c1", "c2"] },
      { key: "unknown:orphan", severity: "warning", rows: ["h"] },
    ]);
  });

  it("keeps a published group's name and help when an unpublished kind has the same kind text", () => {
    const groups = new FindingGrouping(OTHER_ONLY).groupsOf([
      row("o", "other"),
      row("oc", "other.churn"),
    ]);

    expect(
      groups.map(({ key, name, help, rows }) => ({
        key,
        name,
        help,
        rows: rows.map((one) => one.record.id),
      })),
    ).toEqual([
      { key: "kind:other", name: "Other", help: HELP, rows: ["oc"] },
      { key: "unknown:other", name: "Other", help: null, rows: ["o"] },
    ]);
  });
});

describe("FindingGrouping.withEmptyGroups", () => {
  it("adds an empty group for each published group whose sensor has not run, once per key, in published order", () => {
    const groups = new FindingGrouping(PUBLISHED).groupsOf([
      row("al", "alpha"),
    ]);
    const shape = (noneYet: (sensor: string) => boolean) =>
      new FindingGrouping(PUBLISHED)
        .withEmptyGroups(groups, ({ sensor }) => noneYet(sensor))
        .map((g) => ({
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
    const groups = new FindingGrouping(PUBLISHED).groupsOf([
      row("al", "alpha"),
    ]);

    expect(groups).toHaveLength(1);
    expect(
      new FindingGrouping(PUBLISHED).withEmptyGroups(groups, () => false),
    ).toEqual(groups);
    expect(new FindingGrouping().withEmptyGroups([], () => true)).toEqual([]);
  });

  it("adds the empty published group when only an unpublished kind has the same kind text", () => {
    const groups = new FindingGrouping(OTHER_ONLY).groupsOf([
      row("o", "other"),
    ]);

    expect(
      new FindingGrouping(OTHER_ONLY)
        .withEmptyGroups(groups, () => true)
        .map((g) => ({
          key: g.key,
          help: g.help,
          rows: g.rows.length,
        })),
    ).toEqual([
      { key: "kind:other", help: HELP, rows: 0 },
      { key: "unknown:other", help: null, rows: 1 },
    ]);
  });
});

describe("FindingGrouping.ownerOf", () => {
  it("names the sensor that publishes a key and no one for another key", () => {
    expect(new FindingGrouping(PUBLISHED).ownerOf("kind:beta")).toBe("one");
    expect(new FindingGrouping(PUBLISHED).ownerOf("kind:other")).toBe("two");
    expect(new FindingGrouping(PUBLISHED).ownerOf("kind:zeta")).toBeUndefined();
    expect(new FindingGrouping().ownerOf("kind:beta")).toBeUndefined();
  });
});

describe("FindingGrouping.groupFor", () => {
  it("takes the first group whose pattern binds every placeholder to a non-empty segment", () => {
    expect(
      ["other.churn", "other.", "other", "other.a.b"].map(
        (kind) =>
          new FindingGrouping({ groups: GROUPS }).groupFor(kind)?.sensor,
      ),
    ).toEqual(["two", undefined, undefined, "three"]);
  });
});

describe("FindingKind.label", () => {
  it.each([
    ["rule-violation", "Rule violation"],
    ["unused_exports", "Unused exports"],
    ["flaky_thing", "Flaky thing"],
    ["--", "--"],
    ["", ""],
  ])("reads %s as %s", (kind, label) => {
    expect(new FindingKind(kind).label()).toBe(label);
  });
});
