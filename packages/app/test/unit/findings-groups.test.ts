import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Finding,
  FindingGrouping,
  type SensorFindings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { EMPTY_CATALOG } from "../../src/finding-catalog";
import { sentenceOf } from "../../src/finding-sentence";
import { findingRows } from "../../src/findings-order";
import { structureCatalog } from "../fixtures";

const CATALOG = structureCatalog();

function record(
  id: string,
  kind: string,
  severity: "violation" | "warning" = "warning",
  measures?: Record<string, number>,
): Finding {
  return Finding.stored({
    id,
    kind,
    severity,
    principle: "p",
    summary: id,
    files: [`${id}.py`],
    ...(measures ? { measures } : {}),
  });
}

function document(
  name: string,
  findings: Finding[],
  reported = false,
): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    ...(reported ? { reportedAt: "2026-11-02T10:00:00.000Z" } : {}),
    findings,
  };
}

const names = (documents: SensorFindings[], catalog = CATALOG) =>
  new FindingGrouping(catalog)
    .groupsOf(findingRows(documents))
    .map((group) => group.name);

describe("FindingGrouping.groupsOf", () => {
  it("orders groups by installed sensor display name and omits empty groups", () => {
    const all = [
      record("lc", "coverage"),
      record("mu", "mutation"),
      record("cr", "crap"),
      record("du", "duplication"),
      record("ue", "unused_exports"),
      record("or", "orphan"),
      record("cy", "cycle"),
      record("rv", "rule-violation", "violation"),
    ];

    expect(names([document("structure", all)])).toEqual([
      "C.R.A.P.",
      "Low coverage",
      "Mutations",
      "Breaks the policy",
      "Import cycle",
      "Orphan",
      "Unused exports",
      "Duplicated code",
    ]);
    expect(names([document("structure", [record("or", "orphan")])])).toEqual([
      "Orphan",
    ]);
  });

  it("groups a stable_abstractions record from an old cached file under its kind", () => {
    const old = document("structure", [
      record("sa", "stable_abstractions", "warning", {
        abstractness: 0,
        instability: 0.23,
      }),
    ]);
    const [group] = new FindingGrouping(CATALOG).groupsOf(findingRows([old]));

    expect(group?.key).toBe("unknown:stable_abstractions");
    expect(group?.name).toBe("Stable abstractions");
  });

  it("shows a stable_dependencies record from another file under its kind with its own summary", () => {
    const old = document("review", [
      record("sd", "stable_dependencies").with({
        summary: "folder a depends on folder b, which is less stable",
      }),
      record("c", "cycle"),
    ]);
    const rows = findingRows([old]);
    const groups = new FindingGrouping(CATALOG).groupsOf(rows);
    const shown = groups.find(
      (one) => one.key === "unknown:stable_dependencies",
    );

    expect(groups.map((one) => one.key)).toContain("kind:cycle");
    expect(shown?.rows).toHaveLength(1);
    expect(
      sentenceOf(
        {
          record: shown?.rows[0]?.record as Finding,
          reported: false,
        },
        CATALOG,
      ),
    ).toBe("folder a depends on folder b, which is less stable");
  });

  it("shows a hub record without used_by from another file under its kind with its own summary", () => {
    const old = document("review", [
      record("hu", "hub").with({
        summary: "app/place.py is imported by 3 modules and imports 3",
      }),
      record("c", "cycle"),
    ]);
    const groups = new FindingGrouping().groupsOf(findingRows([old]));
    const shown = groups.find((one) => one.key === "unknown:hub");

    expect(groups.map((one) => one.key)).toContain("unknown:cycle");
    expect(shown?.rows).toHaveLength(1);
    expect(
      sentenceOf(
        {
          record: shown?.rows[0]?.record as Finding,
          reported: false,
        },
        CATALOG,
      ),
    ).toBe("app/place.py is imported by 3 modules and imports 3");
  });

  it("shows a folder_cycle record from an old file under its kind with its own summary", () => {
    const old = document("review", [
      record("fc", "folder_cycle").with({
        summary: "folders a and b import each other",
      }),
    ]);
    const rows = findingRows([old]);
    const [group] = new FindingGrouping(CATALOG).groupsOf(rows);

    expect(group?.key).toBe("unknown:folder_cycle");
    expect(group?.rows).toHaveLength(1);
    const [row] = rows;

    expect(
      sentenceOf(
        { record: row?.record as Finding, reported: false },
        EMPTY_CATALOG,
      ),
    ).toBe("folders a and b import each other");
  });

  it("shows a policy_drift record from an old file under its kind with its own summary", () => {
    const old = document("review", [
      record("pd", "policy_drift").with({
        summary: "folder a holds 1 scanned modules that no component covers",
      }),
    ]);
    const rows = findingRows([old]);
    const [group] = new FindingGrouping(CATALOG).groupsOf(rows);

    expect(group?.key).toBe("unknown:policy_drift");
    expect(group?.rows).toHaveLength(1);
    const [row] = rows;

    expect(
      sentenceOf(
        { record: row?.record as Finding, reported: false },
        EMPTY_CATALOG,
      ),
    ).toBe("folder a holds 1 scanned modules that no component covers");
  });

  it("puts a report under its sensor name after the fixed kinds, then unknown kinds by name", () => {
    expect(
      names([
        document("zeta", [record("z", "zebra")]),
        document("review", [record("r", "cycle")], true),
        document("structure", [record("c", "cycle"), record("a", "alpha")]),
      ]),
    ).toEqual(["Import cycle", "review", "Alpha", "Zebra"]);
  });

  it("groups coverage records of every metric together", () => {
    const groups = new FindingGrouping(CATALOG).groupsOf(
      findingRows([
        document("t", [record("a", "coverage"), record("b", "coverage")]),
      ]),
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.key).toBe("kind:coverage");
    expect(groups[0]?.rows).toHaveLength(2);
  });

  it("gives the three installed sensors' keys in the order crap, coverage, mutation before the structure groups", () => {
    const groups = new FindingGrouping(CATALOG).groupsOf(
      findingRows([
        document("t", [
          record("lc", "coverage"),
          record("mu", "mutation"),
          record("cr", "crap"),
          record("or", "orphan"),
        ]),
      ]),
    );

    expect(groups.map((group) => group.key)).toEqual([
      "kind:crap",
      "kind:coverage",
      "kind:mutation",
      "kind:orphan",
    ]);
  });

  it("keeps the generic name and key for a kind the catalog does not know", () => {
    const groups = new FindingGrouping(CATALOG).groupsOf(
      findingRows([document("t", [record("x", "flaky_thing")])]),
    );

    expect(groups[0]?.key).toBe("unknown:flaky_thing");
    expect(groups[0]?.name).toBe("Flaky thing");
    expect(groups[0]?.help).toBeNull();
  });

  it("gives the generic group to crap, mutation and coverage rows when the catalog is empty", () => {
    const groups = new FindingGrouping(EMPTY_CATALOG).groupsOf(
      findingRows([
        document("t", [
          record("cr", "crap"),
          record("mu", "mutation"),
          record("lc", "coverage"),
        ]),
      ]),
    );

    expect(groups.map((group) => [group.key, group.name, group.help])).toEqual([
      ["unknown:coverage", "Coverage", null],
      ["unknown:crap", "Crap", null],
      ["unknown:mutation", "Mutation", null],
    ]);
  });

  it("gives structural kinds the generic group and no help when the catalog is empty", () => {
    const groups = new FindingGrouping(EMPTY_CATALOG).groupsOf(
      findingRows([
        document("structure", [
          record("rv", "rule-violation"),
          record("cy", "cycle"),
        ]),
      ]),
    );

    expect(groups.map((group) => [group.key, group.name, group.help])).toEqual([
      ["unknown:cycle", "Cycle", null],
      ["unknown:rule-violation", "Rule violation", null],
    ]);
  });

  it("marks a group red when a row is a violation and keeps rule-violation first", () => {
    const groups = new FindingGrouping(CATALOG).groupsOf(
      findingRows([
        document("t", [
          record("h", "orphan"),
          record("c1", "cycle", "violation"),
          record("c2", "cycle"),
          record("v", "rule-violation", "violation"),
        ]),
      ]),
    );

    expect(groups.map((group) => [group.name, group.severity])).toEqual([
      ["Breaks the policy", "violation"],
      ["Import cycle", "violation"],
      ["Orphan", "warning"],
    ]);
    expect(groups[1]?.rows.map((row) => row.id)).toEqual(["c1", "c2"]);
  });
});

describe("FindingGrouping.withEmptyGroups", () => {
  const rows = findingRows([
    document("structure", [record("or", "orphan")]),
    document("a", [record("du", "duplication")]),
  ]);

  it("adds an empty group for a sensor with no current result, in panel order", () => {
    const groups = new FindingGrouping(CATALOG).withEmptyGroups(
      new FindingGrouping(CATALOG).groupsOf(rows),
      ({ sensor }) => ["crap", "mutation"].includes(sensor),
    );

    expect(groups.map((group) => [group.key, group.rows.length])).toEqual([
      ["kind:crap", 0],
      ["kind:coverage", 0],
      ["kind:mutation", 0],
      ["kind:orphan", 1],
      ["kind:duplication", 1],
    ]);
  });

  it("keeps a group that already has findings and adds nothing when every sensor is current", () => {
    const groups = new FindingGrouping(CATALOG).groupsOf(rows);

    expect(
      new FindingGrouping(CATALOG)
        .withEmptyGroups(groups, () => true)
        .map((g) => g.key),
    ).toEqual([
      "kind:crap",
      "kind:coverage",
      "kind:mutation",
      "kind:rule-violation",
      "kind:cycle",
      "kind:orphan",
      "kind:unused_exports",
      "kind:private_imports",
      "kind:long_function",
      "kind:complexity",
      "kind:duplication",
    ]);
    expect(
      new FindingGrouping(CATALOG).withEmptyGroups(groups, () => false),
    ).toEqual(groups);
  });
});

describe("private imports group", () => {
  it("is placed after Unused exports", () => {
    expect(
      names([
        document("structure", [
          record("pi", "private_imports"),
          record("ue", "unused_exports"),
        ]),
      ]),
    ).toEqual(["Unused exports", "Private imports"]);
  });
});

describe("long functions group", () => {
  it("is placed after Private imports", () => {
    expect(
      names([
        document("structure", [
          record("lf", "long_function"),
          record("pi", "private_imports"),
        ]),
      ]),
    ).toEqual(["Private imports", "Long functions"]);
  });
});

describe("complexity group", () => {
  it("is placed after Long functions", () => {
    expect(
      names([
        document("structure", [
          record("cx", "complexity"),
          record("lf", "long_function"),
        ]),
      ]),
    ).toEqual(["Long functions", "Complexity"]);
  });
});

describe("FindingGrouping.withEmptyGroups with an empty catalog", () => {
  it("adds no group", () => {
    const groups = new FindingGrouping(EMPTY_CATALOG).withEmptyGroups(
      [],
      () => true,
    );

    expect(groups.map((g) => g.key)).toEqual([]);
  });
});

describe("FindingGrouping.ownerOf", () => {
  it("names the structure sensor for duplication and no one for another kind", () => {
    expect(new FindingGrouping(CATALOG).ownerOf("kind:duplication")).toBe(
      "structure",
    );
    expect(
      new FindingGrouping(EMPTY_CATALOG).ownerOf("kind:duplication"),
    ).toBeUndefined();
    expect(
      new FindingGrouping(CATALOG).ownerOf("kind:flaky_thing"),
    ).toBeUndefined();
  });
});

describe("the structure sensor's finding groups", () => {
  const entries = CATALOG.groups.filter((one) => one.sensor === "structure");

  it("is what FindingGrouping.groupsOf names, orders and explains", () => {
    expect(entries).toHaveLength(8);

    const all = entries.map((one, index) => record(`r${index}`, one.pattern));
    const groups = new FindingGrouping(CATALOG).groupsOf(
      findingRows([document("structure", all)]),
    );

    expect(groups.map((g) => g.name)).toEqual(entries.map((one) => one.name));
    expect(groups.map((g) => g.help)).toEqual(entries.map((one) => one.help));
  });

  it("gives no help to a reported group or an unknown kind", () => {
    const rows = findingRows([
      document("structure", [record("a", "cycle")]),
      document("alpha", [record("b", "note")], true),
      document("structure", [
        record("c", "style"),
        record("d", "stable_abstractions"),
      ]),
    ]);
    const byName = Object.fromEntries(
      new FindingGrouping(CATALOG).groupsOf(rows).map((g) => [g.name, g.help]),
    );

    expect(byName["Import cycle"]).not.toBeNull();
    expect(byName.alpha).toBeNull();
    expect(byName.Style).toBeNull();
    expect(byName["Stable abstractions"]).toBeNull();
  });
  const srcUrl = new URL("../../src/index.ts", import.meta.url).href;
  const srcDir = new URL(".", srcUrl).pathname.slice(0, -1);

  it("is named by the glossary but its help text is not repeated there", () => {
    const glossary = readFileSync(
      resolve(srcDir, "../../../docs/glossary.md"),
      "utf8",
    );
    const row = glossary
      .split("\n")
      .find((line) => line.startsWith("| Finding group name |"));

    expect(row).toBeDefined();

    const every = CATALOG.groups.map((one) => ({
      name: one.name,
      ...one.help,
    }));

    for (const one of every) {
      expect(row).toContain(one.name);
      expect(glossary).not.toContain(one.means);
      expect(glossary).not.toContain(one.todo);
    }
  });
});
