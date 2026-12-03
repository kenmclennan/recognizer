import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { PRELUDE, scenario } from "../look-change-views-support";
import { lookRoot } from "../look-root";

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
(async () => {
  const five = await mount(Object.fromEntries([1, 2, 3, 4, 5].map((n) => ["v" + n, make({})])));
  click(five.q(".view-list"));
  facts.five = { items: five.all(".view-item").length, all: five.all(".view-all").length, chips: five.all(".view-item-chip").length };

  const six = await mount(Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => ["v" + n, make({})])));
  click(six.q(".view-list"));
  facts.six = { items: six.all(".view-item").length, all: six.q(".view-all").textContent };
  click(six.q(".view-all"));
  await tick();
  facts.sixPanel = { open: getComputedStyle(six.q(".views-panel")).display !== "none", rows: six.all(".views-row").length, menuHidden: six.q(".view-menu").hidden };

  const rails = await mount({});
  facts.rail = rails.all(".rail button").map((b) => b.getAttribute("data-label"));

  const panel = await mount({
    alpha: make({}, [{ kind: "pick", module: "p/a.py" }]),
    beta: make({}),
    live: make({ change: { base: "main", head: "feat" } }),
    merged: make({ change: { base: "main", head: "old" } }),
    ghost: make({ change: { base: "main", head: "ghost" } }),
    broken: make({}, [{ kind: "pick", module: "p/missing.py" }]),
    noted: make({ notes: [{ module: "p/a.py", text: "x", by: "Ken" }] }),
  }, {
    "main..feat": range([]),
    "main..old": range([], { headCommit: "01d0012", merged: true }),
    "main..ghost": range([], { headCommit: null }),
  });
  click(panel.q(".rail-views"));
  await tick(2);
  const rowOf = (name) => panel.all(".views-row").find((r) => r.dataset.view === name);
  facts.panel = {
    live: panel.all(".views-row:not(.stale):not(.invalid)").map((r) => r.dataset.view),
    stale: panel.all(".views-row.stale").map((r) => [r.dataset.view, [...r.querySelectorAll(".views-row-reason")].map((n) => n.textContent)]),
    heading: panel.q(".views-stale-header").textContent,
    chips: panel.all(".views-panel [class*='chip']").length,
    descriptions: Object.fromEntries(["alpha", "beta"].map((n) => [n, rowOf(n).querySelector(".views-row-description").textContent])),
    metas: Object.fromEntries(["alpha", "beta", "live"].map((n) => [n, rowOf(n).querySelector(".views-row-meta")?.textContent ?? null])),
    notes: rowOf("noted").querySelector(".views-row-meta").textContent,
    liveHasDelete: rowOf("alpha").querySelector(".views-delete") !== null,
    files: panel.world.files.size,
    railIndex: panel.all(".rail button").map((b) => b.getAttribute("data-label")).indexOf("Views"),
  };
  panel.world.edit("alpha", make({}, [{ kind: "pick", module: "p/a.py" }]));
  await tick(2);
  facts.panelAfterRefresh = { files: panel.world.files.size, removed: panel.world.removed.length };

  click(rowOf("merged").querySelector(".views-delete"));
  await tick(2);
  const deletedLine = () => panel.lines().find((line) => line.querySelector(".msg-text").textContent.startsWith("Deleted"));
  facts.deleted = { has: panel.world.files.has("merged"), line: deletedLine().querySelector(".msg-text").textContent, staleLeft: panel.all(".views-row.stale").map((r) => r.dataset.view) };
  click(deletedLine().querySelector(".msg-act"));
  await tick(2);
  facts.undone = { has: panel.world.files.has("merged"), staleBack: panel.all(".views-row.stale").map((r) => r.dataset.view) };

  const offline = await mount({ live: make({ change: { base: "main", head: "feat" } }) });
  click(offline.q(".rail-views"));
  await tick(2);
  facts.offline = { stale: offline.all(".views-row.stale").length, live: offline.all(".views-row").length };
  live.dispose();
  document.getElementById("out").textContent = btoa(JSON.stringify(facts));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  five: { items: number; all: number; chips: number };
  six: { items: number; all: string };
  sixPanel: { open: boolean; rows: number; menuHidden: boolean };
  rail: string[];
  panel: {
    live: string[];
    stale: [string, string[]][];
    heading: string;
    chips: number;
    descriptions: Record<string, string>;
    metas: Record<string, string | null>;
    notes: string;
    liveHasDelete: boolean;
    files: number;
    railIndex: number;
  };
  panelAfterRefresh: { files: number; removed: number };
  deleted: { has: boolean; line: string; staleLeft: string[] };
  undone: { has: boolean; staleBack: string[] };
  offline: { stale: number; live: number };
};

describe.skipIf(webkit === undefined)("change views in a real browser", () => {
  let f: Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "change-views-look");
  }, scaledTimeout(180000));

  it("drops down five views with no chip and offers All views only past five", () => {
    expect(f.five).toEqual({ items: 5, all: 0, chips: 0 });
    expect(f.six.items).toBe(5);
    expect(f.six.all).toBe("All views (6)");
  });

  it("opens the Views panel from the All views link", () => {
    expect(f.sixPanel).toEqual({ open: true, rows: 6, menuHidden: true });
  });

  it("puts the Views icon between Files and Notes", () => {
    expect(f.rail.slice(0, 3)).toEqual(["Files", "Commits", "Views"]);
    expect(f.panel.railIndex).toBe(2);
  });

  it("lists live views first with ranges and note counts, then a Stale heading", () => {
    expect(f.panel.live).toEqual(["alpha", "beta", "live", "noted"]);
    expect(f.panel.chips).toBe(0);
    expect(f.panel.descriptions).toEqual({ alpha: "d", beta: "d" });
    expect(f.panel.metas).toEqual({
      alpha: "",
      beta: "",
      live: "Changes main to feat",
    });
    expect(f.panel.notes).toBe("1 note");
    expect(f.panel.heading).toBe("Stale");
    expect(f.panel.liveHasDelete).toBe(true);
  });

  it("lists the stale views with their reasons and deletes nothing on its own", () => {
    expect(f.panel.stale).toEqual([
      ["broken", ["step 1 p/missing.py no longer resolves"]],
      ["ghost", ["head ghost is not in the repository"]],
      ["merged", ["head old is merged into main"]],
    ]);
    expect(f.panel.files).toBe(7);
    expect(f.panelAfterRefresh).toEqual({ files: 7, removed: 0 });
  });

  it("deletes on the click and restores the file from the footer Undo", () => {
    expect(f.deleted.has).toBe(false);
    expect(f.deleted.line).toBe("Deleted merged");
    expect(f.deleted.staleLeft).toEqual(["broken", "ghost"]);
    expect(f.undone.has).toBe(true);
    expect(f.undone.staleBack).toEqual(["broken", "ghost", "merged"]);
  });

  it("treats a missing git answer as live, never stale", () => {
    expect(f.offline).toEqual({ stale: 0, live: 1 });
  });
});
