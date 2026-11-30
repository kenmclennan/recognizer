import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { PRELUDE, scenario } from "../look-change-views-support";
import { lookRoot } from "../look-root";

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
(async () => {
  const change = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, {
    "main..feat": range([{ status: "M", path: "p/a.py" }, { status: "A", path: "p/b.py" }, { status: "D", path: "p/gone.py" }, { status: "A", path: "p/zz.py" }]),
  }, { base999: [BASE_DOCUMENT] });
  await openFirst(change);
  facts.change = {
    boxes: change.all(".box").map((b) => [b.dataset.id, markOf(b)]),
    removedBoxes: change.all(".box.mark-removed").map((b) => b.dataset.id),
    removedDash: change.q(".box.mark-removed .box-body") ? getComputedStyle(change.q(".box.mark-removed .box-body")).strokeDasharray : null,
    removedStrike: change.q(".box.mark-removed .name") ? getComputedStyle(change.q(".box.mark-removed .name")).textDecorationLine : null,
    legend: (openLegend(change), legendRows(change)),
    chip: change.q(".view-range-chip").textContent,
    footer: change.count(),
    bodyText: change.host.textContent.includes("proposed"),
  };

  const union = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, {
    "main..feat": range([
      { status: "M", path: "p/a.py" },
      { status: "A", path: "p/added.py" },
      { status: "D", path: "p/gone.py" },
      { status: "R", path: "p/new.py", from: "p/old.py" },
      { status: "M", path: "tests/t_mod.py" },
      { status: "A", path: "tests/t_added.py" },
      { status: "D", path: "tests/t_gone.py" },
      { status: "R", path: "tests/t_new.py", from: "tests/t_old.py" },
    ]),
  }, UNION_DOCUMENTS);
  await openFirst(union);
  await tick(2);
  const rectOf = (m, id) => { const r = m.q('.box[data-id="' + id + '"] .box-body').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const unionBoxes = union.all(".box.module");
  const frames = union.all(".box.folder");
  facts.union = {
    boxes: unionBoxes.map((b) => [b.dataset.id, markOf(b)]).sort((a, b) => a[0].localeCompare(b[0])),
    renamedTitle: union.q('.box[data-id="p/new.py"] title')?.textContent ?? null,
    footer: union.count(),
    goneInsideSiblingColumn: (() => { const gone = rectOf(union, "p/gone.py"); const sibling = rectOf(union, "p/a.py"); const all = unionBoxes.map((b) => rectOf(union, b.dataset.id)); const bottomMost = Math.max(...all.map((r) => r.bottom)); return { sameBand: gone.top <= bottomMost && gone.bottom <= bottomMost, belowScene: gone.top > Math.max(...all.filter((r) => r !== gone).map((r) => r.bottom)), siblingTop: sibling.top }; })(),
    frames: frames.length,
    emptyHintHidden: union.q(".empty-canvas") === null ? null : union.q(".empty-canvas").hidden,
    countLine: union.count().split(" files on the canvas")[0],
  };

  const headless = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, {
    "main..feat": range([{ status: "M", path: "p/a.py" }]),
  }, { base999: [BASE_DOCUMENT] }, { feed01: "head checkout failed" });
  await openFirst(headless);
  facts.headUnreadable = { footer: headless.count(), boxes: headless.all(".box").map((b) => b.dataset.id) };

  const unreadable = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, {
    "main..feat": range([{ status: "M", path: "p/a.py" }, { status: "D", path: "p/gone.py" }]),
  }, {}, { base999: "config is broken" });
  await openFirst(unreadable);
  facts.unreadable = { footer: unreadable.count() };

  const gone = await mount({ gone: make({ change: { base: "main", head: "ghost" } }) }, {
    "main..ghost": range([], { headCommit: null }),
  });
  await openFirst(gone);
  openLegend(gone);
  facts.headGone = { boxes: gone.all(".box").map((b) => b.dataset.id), footer: gone.count(), legendShown: legendRows(gone).length > 0, proposed: gone.host.textContent.includes("proposed") };

  const linkedRanges = { "main..feat": range([{ status: "M", path: "p/a.py" }, { status: "A", path: "p/b.py" }]) };
  const linked = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, linkedRanges);
  linked.world.pending.push("chg");
  live.explorer().openLinkedView();
  await tick(3);
  openLegend(linked);
  facts.linked = {
    marks: linked.all(".box").map((b) => [b.dataset.id, markOf(b)]),
    footer: linked.count(),
    legend: legendRows(linked),
    chip: linked.q(".view-range-chip").textContent,
  };

  const carried = live.explorer().carry();
  const rebuilt = await draw(linked.world, { carried });
  await tick(3);
  facts.rebuilt = {
    marks: rebuilt.all(".box").map((b) => [b.dataset.id, markOf(b)]),
    footer: rebuilt.count(),
    chip: rebuilt.q(".view-range-chip").textContent,
  };

  const plainLegend = await mount({ w: make({}, [{ kind: "pick", module: "p/a.py" }]) });
  await openFirst(plainLegend);
  openLegend(plainLegend);
  facts.plainLegend = legendRows(plainLegend);

  let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  const late = await mount({ chg: make({ change: { base: "main", head: "feat" } }) }, {
    "main..feat": range([{ status: "A", path: "p/c.py" }], { baseCommit: commit }),
  }, {}, {}, { hold: (command, args) => command === "core_call" && args.op === "view.range" ? gate : undefined });
  await openFirst(late);
  facts.lateBefore = late.all(".box").map((b) => b.dataset.id);
  release();
  await tick(3);
  facts.lateAfter = late.all(".box").map((b) => b.dataset.id);

  const hexBase = "a".repeat(40);
  const hexHead = "b".repeat(40);
  const named = await mount({ nm: make({ change: { base: hexBase, head: hexHead, name: "branch feat" } }), un: make({ change: { base: hexBase, head: hexHead } }) }, {
    [hexBase + ".." + hexHead]: range([]),
  });
  named.world.pending.push("nm");
  live.explorer().openLinkedView();
  await tick(3);
  facts.named = { chip: named.q(".view-range-chip").textContent, title: named.q(".view-range-chip").title };
  named.world.pending.push("un");
  live.explorer().openLinkedView();
  await tick(3);
  facts.unnamed = { chip: named.q(".view-range-chip").textContent, title: named.q(".view-range-chip").title };
  live.dispose();
  document.getElementById("out").textContent = btoa(JSON.stringify(facts));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  change: {
    boxes: [string, string][];
    removedBoxes: string[];
    removedDash: string;
    removedStrike: string;
    legend: string[];
    chip: string;
    footer: string;
    bodyText: boolean;
  };
  union: {
    boxes: [string, string][];
    emptyHintHidden: boolean | null;
    countLine: string;
    renamedTitle: string | null;
    footer: string;
    goneInsideSiblingColumn: { belowScene: boolean };
  };
  headUnreadable: { footer: string; boxes: string[] };
  unreadable: { footer: string };
  headGone: {
    boxes: string[];
    footer: string;
    legendShown: boolean;
    proposed: boolean;
  };
  linked: {
    marks: [string, string][];
    footer: string;
    legend: string[];
    chip: string;
  };
  rebuilt: { marks: [string, string][]; footer: string; chip: string };
  plainLegend: string[];
  lateBefore: string[];
  lateAfter: string[];
  named: { chip: string; title: string };
  unnamed: { chip: string; title: string };
};

describe.skipIf(webkit === undefined)("change views in a real browser", () => {
  let f: Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(
      HARNESS(recording),
      "change-views-marks-look",
    );
  }, scaledTimeout(180000));

  it("marks added, modified and removed files with a dashed struck removed box", () => {
    expect(f.change.boxes).toEqual(
      expect.arrayContaining([
        ["p/a.py", "modified"],
        ["p/b.py", "added"],
        ["p/gone.py", "removed"],
      ]),
    );
    expect(f.change.removedBoxes).toEqual(["p/gone.py"]);
    expect(f.change.boxes.map((entry) => entry[0])).toContain("p/gone.py");
    expect(f.change.removedDash).not.toBe("none");
    expect(f.change.removedStrike).toBe("line-through");
  });

  it("names the three marks in a legend, shows the range chip and the footer line", () => {
    expect(f.change.legend).toEqual([
      "added",
      "modified",
      "renamed",
      "removed",
    ]);
    expect(f.change.chip).toBe("main..feat");
    expect(f.change.footer).toContain("diffed against main..feat just now");
    expect(f.change.footer).toContain("1 changed files matched no file");
    expect(f.change.bodyText).toBe(false);
  });

  it("says why removed files could not be marked when the base scan failed, and not when it succeeded", () => {
    expect(f.unreadable.footer).toContain(
      "removed files could not be marked: config is broken",
    );
    expect(f.change.footer).not.toContain("could not be marked");
  });

  it("draws a node for every counted file: added, removed in its folder, renamed once at its new path, and no test file", () => {
    expect(f.union.boxes).toEqual([
      ["p/a.py", "modified"],
      ["p/added.py", "added"],
      ["p/gone.py", "removed"],
      ["p/new.py", "renamed"],
    ]);
    expect(f.union.goneInsideSiblingColumn.belowScene).toBe(false);
    expect(f.union.renamedTitle).toBe("renamed from p/old.py");
    expect(f.union.footer).toContain("diffed against main..feat just now");
    expect(f.union.footer).not.toContain("could not be read");
  });

  it("counts every drawn box as open: the empty hint is hidden and the footer counts the boxes drawn against the files in the range", () => {
    expect(f.union.emptyHintHidden).toBe(true);
    expect(f.union.countLine).toBe("4 of 5");
  });

  it("states the head unreadable in the footer rather than dropping files", () => {
    expect(f.headUnreadable.footer).toContain(
      "the head could not be read, so added and renamed files may be missing: head checkout failed",
    );
  });

  it("lands the marks, footer line, chip and legend entries when a change view is opened by link", () => {
    expect(f.linked.marks).toEqual(
      expect.arrayContaining([
        ["p/a.py", "modified"],
        ["p/b.py", "added"],
      ]),
    );
    expect(f.linked.footer).toContain("diffed against main..feat just now");
    expect(f.linked.chip).toBe("main..feat");
    expect(f.linked.legend).toEqual([
      "added",
      "modified",
      "renamed",
      "removed",
    ]);
  });

  it("lands the marks again when a rescan rebuilds the explorer around an open change view", () => {
    expect(f.rebuilt.marks).toEqual(
      expect.arrayContaining([
        ["p/a.py", "modified"],
        ["p/b.py", "added"],
      ]),
    );
    expect(f.rebuilt.footer).toContain("diffed against main..feat just now");
    expect(f.rebuilt.chip).toBe("main..feat");
  });

  it("shows a stored name as the chip and a view without one as the short ids, both with the full range on hover", () => {
    const full = `${"a".repeat(40)}..${"b".repeat(40)}`;

    expect(f.named).toEqual({ chip: "branch feat", title: full });
    expect(f.unnamed).toEqual({ chip: "aaaaaaaa..bbbbbbbb", title: full });
  });

  it("carries the change entries in the Legend only while a change view is open", () => {
    expect(f.plainLegend).toEqual([]);
  });

  it("opens a view whose head is gone with its picks only and says so", () => {
    expect(f.headGone.boxes).toEqual(["p/a.py"]);
    expect(f.headGone.footer).toContain("head ghost is not in the repository");
    expect(f.headGone.legendShown).toBe(false);
    expect(f.headGone.proposed).toBe(false);
  });

  it("draws the picks first and the marks when the range resolves late", () => {
    expect(f.lateBefore).toEqual(["p/a.py"]);
    expect(f.lateAfter).toEqual(expect.arrayContaining(["p/a.py", "p/c.py"]));
  });
});
