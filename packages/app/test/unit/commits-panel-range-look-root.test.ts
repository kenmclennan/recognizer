import { beforeAll, describe, expect, it, vi } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import {
  GHOST_STEPS,
  pageHarness,
  recorded,
  stage,
} from "../commits-panel-recordings";

vi.mock("../../../cli/src/serve/history-channel", async () => {
  const module = await import("../../../cli/test/support/in-process-history");

  return module.historyChannelModule;
});

const BODY = `
  const S = RECS.main.shas;
  const short = (name) => S[name].slice(0, 7);
  const sameStyles = (one, other) => { const x = getComputedStyle(one); const y = getComputedStyle(other); return ["backgroundColor", "color", "borderRadius", "padding", "fontSize", "border"].every((key) => x[key] === y[key]); };
  await draw("main");
  await openPanel();
  click(tabNamed("Branches"));
  await tick();
  facts.branchesPanel = { toggle: q(".commits-mode") !== null, removed: [".commits-swap", ".commits-range-open", ".commits-save", ".commits-open-bar"].filter((selector) => q(selector) !== null) };
  click(tabNamed("Pull requests"));
  await tick();
  facts.pulls = { toggle: q(".commits-mode") !== null };
  click(tabNamed("History"));
  await tick();
  const scanTrack = q(".scan-run-mode:not(.commits-mode)");
  facts.toggle = {
    labels: all(".commits-mode button").map((b) => b.textContent),
    on: q(".commits-mode .on").textContent,
    aboveList: q(".commits-mode").getBoundingClientRect().bottom <= q(".commits-list").getBoundingClientRect().top,
    scanFound: scanTrack !== null && scanTrack.querySelector(".on") !== null && scanTrack.querySelector("button:not(.on)") !== null,
    track: scanTrack !== null && sameStyles(q(".commits-mode"), scanTrack),
    onButton: scanTrack !== null && sameStyles(q(".commits-mode .on"), scanTrack.querySelector(".on")),
    offButton: scanTrack !== null && sameStyles(q(".commits-mode button:not(.on)"), scanTrack.querySelector("button:not(.on)")),
    cards: all(".commits-slot").length,
    guide: guide(),
    filterHidden: q(".commits-filter").hidden,
    removed: [".commits-swap", ".commits-range-open", ".commits-save", ".commits-open-bar"].filter((selector) => q(selector) !== null),
  };
  const oneBefore = ranges().length;
  click(rowFor("Middle"));
  await tick();
  facts.one = { chip: q(".view-range-chip").textContent, chipTitle: q(".view-range-chip").title, calls: ranges().slice(oneBefore), cards: all(".commits-slot").length, picked: titlesOf(".commits-row.picked") };
  click(modeButton("range"));
  await tick();
  facts.rangeEmpty = { names: all(".commits-slot-name").map((n) => n.textContent), values: all(".commits-slot-value").map((n) => n.textContent), firstActive: q(".commits-slot.first").classList.contains("active"), lastActive: q(".commits-slot.last").classList.contains("active"), guide: guide(), picked: all(".commits-row.picked").length, clears: all(".commits-slot-clear").length, on: q(".commits-mode .on").textContent };
  const rangeBefore = ranges().length;
  click(rowFor("Middle"));
  await tick();
  facts.rangeFirst = { first: slotText("first"), hint: slotHint("first"), last: slotText("last"), lastActive: q(".commits-slot.last").classList.contains("active"), firstActive: q(".commits-slot.first").classList.contains("active"), guide: guide(), calls: ranges().length - rangeBefore, badges: endBadges(), clears: all(".commits-slot-clear").length, clearIcon: q(".commits-slot-clear svg") !== null };
  click(rowFor("Oldest"));
  await tick();
  facts.rangeBoth = { first: slotText("first"), last: slotText("last"), firstHint: slotHint("first"), lastHint: slotHint("last"), shaded: titlesOf(".commits-row.shaded"), badges: endBadges(), guide: guide(), calls: ranges().slice(rangeBefore) };
  click(q(".commits-slot.first .commits-slot-clear"));
  await tick();
  facts.cleared = { first: slotText("first"), last: slotText("last"), shaded: all(".commits-row.shaded").length };
  click(q(".commits-slot.first .commits-slot-clear"));
  await tick();
  facts.clearedAll = { first: slotText("first"), last: slotText("last"), clears: all(".commits-slot-clear").length };
  const orderBefore = ranges().length;
  click(rowFor("Middle"));
  click(rowFor("Oldest"));
  await tick();
  click(q(".commits-slot.first .commits-slot-clear"));
  click(q(".commits-slot.first .commits-slot-clear"));
  click(rowFor("Oldest"));
  click(rowFor("Middle"));
  await tick();
  facts.orders = ranges().slice(orderBefore);

  await draw("main");
  await openPanel();
  click(modeButton("range"));
  const finalBefore = ranges().length;
  click(rowFor("Newest"));
  click(rowFor("Older"));
  await tick();
  facts.viewsBefore = sentCount("view.save");
  await tick();
  facts.rangeCalls = ranges().slice(-1);
  facts.openedOnce = ranges().length - finalBefore;
  click(q(".rail-views"));
  await tick();
  const viewRows = all(".views-row").length;
  click(q(".rail-commits"));
  await tick();
  facts.draft = {
    viewRows,
    name: q(".view-name-text").textContent,
    chip: q(".view-range-chip").textContent,
    chipTitle: q(".view-range-chip").title,
    unsaved: q(".view-unsaved") !== null && !q(".view-unsaved").hidden,
    saveGone: q(".commits-save") === null,
    boxes: all(".box").map((b) => b.dataset.id).sort(),
    files: sentCount("view.save"),
    recent: sentCount("record_recent_view"),
  };
  facts.countsBeforeBack = ranges().length;
  click(q(".view-back"));
  await tick();
  facts.back = { boxes: all(".box").length, name: q(".view-name-text").textContent, unsaved: !q(".view-unsaved").hidden };
  click(q(".view-forward"));
  await tick();
  facts.forward = { chip: q(".view-range-chip").textContent, chipTitle: q(".view-range-chip").title, name: q(".view-name-text").textContent, unsaved: !q(".view-unsaved").hidden, extraCalls: ranges().length - facts.countsBeforeBack, boxes: all(".box").map((b) => b.dataset.id).sort() };
  click(q(".view-save"));
  await tick();
  const dialogName = q(".view-field-name");
  dialogName.value = "gifts";
  dialogName.dispatchEvent(new Event("input", { bubbles: true }));
  const description = q(".view-field-description");
  description.value = "what changed";
  description.dispatchEvent(new Event("input", { bubbles: true }));
  click(q(".view-confirm"));
  await tick();
  const written = drawn.sent().filter((one) => one.command === "core_call" && one.args.op === "view.save").map((one) => one.args.args);
  facts.saved = { file: written.length === 0 ? null : written[written.length - 1].view, name: q(".view-name-text").textContent, unsaved: !q(".view-unsaved").hidden };

  const viewText = JSON.stringify({ schema_version: 4, description: "d", commit: RECS.main.loaded.scans[0].document.commit, steps: [{ kind: "pick", module: "p/a.py" }] }, null, 2) + "\\n";
  await draw("main", { views: [{ name: "v", text: viewText }] });
  await tick();
  click(q(".view-list"));
  click(q(".view-item"));
  await tick();
  click(q('.tree .row[data-path="p"] .reye'));
  await tick();
  click(q(".rail-commits"));
  await tick();
  click(modeButton("range"));
  click(rowFor("Newest"));
  const askedBefore = ranges().length;
  click(rowFor("Older"));
  await tick();
  facts.guard = { dialog: q(".unsaved-dialog-body") === null ? null : q(".unsaved-dialog-body").textContent, ranges: ranges().length - askedBefore };

  await draw("ghost");
  const countOf = () => { const r = rowFor("Ghost range"); return { count: r.querySelector(".commits-impact-count").textContent, other: (r.querySelector(".commits-impact-other") || { textContent: null }).textContent }; };
  await openPanel();
  const ghostBefore = countOf();
  click(rowFor("Ghost range"));
  await tick(30);
  const ghostAfter = countOf();
  const tipNode = rowFor("Ghost range").querySelector(".commits-impact");
  tipNode.dispatchEvent(new PointerEvent("pointerenter", { clientX: 60, clientY: 60, bubbles: false }));
  facts.ghostCounts = { before: ghostBefore, after: ghostAfter, tip: [...q(".commits-card").children].map((n) => n.textContent) };
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "the Commits panel in a real browser",
  () => {
    let f = {} as Facts;
    let s = {} as Record<string, string>;

    beforeAll(async () => {
      const main = await recorded({ stages: () => [stage("base")] });
      const ghost = await recorded({
        steps: GHOST_STEPS,
        branches: false,
        stages: () => [stage("base")],
      });

      s = main.shas as Record<string, string>;
      f = await collectFacts<Facts>(
        pageHarness({ main, ghost }, BODY),
        "commits-panel-range",
      );
    }, scaledTimeout(240_000));

    const short = (name: string) => (s[name] as string).slice(0, 7);

    it("has a One commit | Range toggle on History only, styled like the Scan panel's toggle, and no From, To, swap, Open or Save as view", () => {
      expect(f.toggle.labels).toEqual(["One commit", "Range"]);
      expect(f.toggle.on).toBe("One commit");
      expect(f.toggle.aboveList).toBe(true);
      expect(f.toggle.scanFound).toBe(true);
      expect(f.toggle.track).toBe(true);
      expect(f.toggle.onButton).toBe(true);
      expect(f.toggle.offButton).toBe(true);
      expect(f.toggle.cards).toBe(0);
      expect(f.toggle.guide).toBe("Click a commit to see what it changed.");
      expect(f.toggle.filterHidden).toBe(false);
      expect(f.toggle.removed).toEqual([]);
      expect(f.branchesPanel.toggle).toBe(false);
      expect(f.pulls.toggle).toBe(false);
      expect(f.branchesPanel.removed).toEqual([]);
    });

    it("in One commit mode a click opens the commit's parent to the commit at once", () => {
      expect(f.one.calls).toEqual([`${s.Older}..${s.Middle}`]);
      expect(f.one.chip).toBe(`commit ${short("Middle")}`);
      expect(f.one.chipTitle).toBe(`${s.Older}..${s.Middle}`);
      expect(f.one.cards).toBe(0);
      expect(f.one.picked).toEqual(["Middle"]);
    });

    it("in Range mode the cards read First and Last with click a commit while empty and highlight the next click", () => {
      expect(f.rangeEmpty.on).toBe("Range");
      expect(f.rangeEmpty.names).toEqual(["First", "Last"]);
      expect(f.rangeEmpty.values).toEqual(["click a commit", "click a commit"]);
      expect(f.rangeEmpty.firstActive).toBe(true);
      expect(f.rangeEmpty.lastActive).toBe(false);
      expect(f.rangeEmpty.guide).toBe("Click the first commit of the range.");
      expect(f.rangeEmpty.picked).toBe(0);
      expect(f.rangeEmpty.clears).toBe(0);
    });

    it("in Range mode the first click fills First with the short id and subject, opens nothing and moves the highlight to Last", () => {
      expect(f.rangeFirst.first).toBe(short("Middle"));
      expect(f.rangeFirst.hint).toBe("Middle");
      expect(f.rangeFirst.last).toBe("click a commit");
      expect(f.rangeFirst.lastActive).toBe(true);
      expect(f.rangeFirst.firstActive).toBe(false);
      expect(f.rangeFirst.guide).toBe("Now click the last commit.");
      expect(f.rangeFirst.calls).toBe(0);
      expect(f.rangeFirst.badges).toEqual(["Middle:First"]);
      expect(f.rangeFirst.clears).toBe(1);
      expect(f.rangeFirst.clearIcon).toBe(true);
    });

    it("in Range mode the second click fills Last, the rows between are shaded and the ends carry First and Last badges", () => {
      expect(f.rangeBoth.first).toBe(short("Oldest"));
      expect(f.rangeBoth.firstHint).toBe("Oldest");
      expect(f.rangeBoth.last).toBe(short("Middle"));
      expect(f.rangeBoth.lastHint).toBe("Middle");
      expect(f.rangeBoth.shaded).toEqual(["Older"]);
      expect(f.rangeBoth.badges).toEqual(["Middle:Last", "Oldest:First"]);
      expect(f.rangeBoth.guide).toBe("3 commits, both ends included.");
      expect(f.rangeBoth.shaded.length + 2).toBe(3);
      expect(f.rangeBoth.calls).toEqual([`${s.Root}..${s.Middle}`]);
    });

    it("in Range mode clearing First makes the remaining commit First and clearing again empties both", () => {
      expect(f.cleared).toEqual({
        first: short("Middle"),
        last: "click a commit",
        shaded: 0,
      });
      expect(f.clearedAll).toEqual({
        first: "click a commit",
        last: "click a commit",
        clears: 0,
      });
    });

    it("in Range mode opens the older commit's parent to the newer commit in both click orders", () => {
      expect(f.orders).toEqual([
        `${s.Root}..${s.Middle}`,
        `${s.Root}..${s.Middle}`,
      ]);
    });

    it("opens a range as an unsaved change view titled from its range with its chip, leaving the Views and recent lists alone", () => {
      expect(f.viewsBefore).toBe(0);
      expect(f.rangeCalls).toEqual([`${s.Oldest}..${s.Newest}`]);
      expect(f.openedOnce).toBe(1);
      expect(f.draft.name).toBe(
        `3 commits, ${short("Older")} to ${short("Newest")}`,
      );
      expect(f.draft.chip).toBe(`${short("Older")} to ${short("Newest")}`);
      expect(f.draft.chipTitle).toBe(`${s.Oldest}..${s.Newest}`);
      expect(f.draft.unsaved).toBe(true);
      expect(f.draft.saveGone).toBe(true);
      expect(f.draft.files).toBe(0);
      expect(f.draft.viewRows).toBe(0);
      expect(f.draft.recent).toBe(0);
      expect(f.draft.boxes).toEqual(["p/a.py", "p/b.py", "p/c.py"]);
    });

    it("steps back off the draft and forward onto it, asking the views port for the range once more", () => {
      expect(f.back.unsaved).toBe(false);
      expect(f.back.name).toBe("Untitled");
      expect(f.back.boxes).toBe(0);
      expect(f.forward.unsaved).toBe(true);
      expect(f.forward.name).toBe(
        `3 commits, ${short("Older")} to ${short("Newest")}`,
      );
      expect(f.forward.chip).toBe(f.draft.chip);
      expect(f.forward.chipTitle).toBe(f.draft.chipTitle);
      expect(f.forward.extraCalls).toBe(1);
      expect(f.forward.boxes).toEqual(["p/a.py", "p/b.py", "p/c.py"]);
    });

    it("saves the draft as a view whose change equals the range and drops the unsaved badge", () => {
      expect(f.saved.file.change).toEqual({
        base: s.Oldest,
        head: s.Newest,
        name: f.draft.chip,
      });
      expect(f.saved.name).toBe("gifts");
      expect(f.saved.unsaved).toBe(false);
    });

    it("asks before opening a range over a modified saved view and opens nothing until answered", () => {
      expect(f.guard.dialog).toContain(
        "Opening the range closes the open view.",
      );
      expect(f.guard.ranges).toBe(0);
    });

    it("popover counts equal the drawn nodes after a change view opens a C# range", () => {
      expect(f.ghostCounts.before).toEqual({ count: "2 files", other: null });
      expect(f.ghostCounts.after).toEqual({
        count: "1 file",
        other: "+1 not on the canvas",
      });
      expect(f.ghostCounts.tip).toContain("1 file not on the canvas");
      expect(f.ghostCounts.tip).toContain("p/ghost.py");
    });
  },
);
