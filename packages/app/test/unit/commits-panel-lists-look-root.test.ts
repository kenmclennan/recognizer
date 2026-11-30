import { beforeAll, describe, expect, it, vi } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import {
  pageHarness,
  recorded,
  stage,
  WORDS_STEPS,
} from "../commits-panel-recordings";

vi.mock("../../../cli/src/serve/history-channel", async () => {
  const module = await import("../../../cli/test/support/in-process-history");

  return module.historyChannelModule;
});

const BODY = `
  await draw("main");
  facts.railLabels = all(".rail button").map((b) => b.getAttribute("data-label"));
  facts.mounted = reads();
  await openPanel();
  facts.opened = { open: q(".rail-commits").classList.contains("open"), display: getComputedStyle(q(".commits-panel")).display, calls: reads(), rows: all(".commits-row").length, branch: q(".commits-on-branch").textContent, chips: all(".commits-chip").map((c) => c.textContent) };

  click(tabNamed("Branches"));
  await tick();
  const impactTexts = () => all(".commits-row").map((r) => ({ count: r.querySelector(".commits-impact-count").textContent, marks: [...r.querySelectorAll(".commits-impact-mark")].map((n) => n.className.replace("commits-impact-mark ", "") + n.textContent), other: (r.querySelector(".commits-impact-other") || { textContent: null }).textContent }));
  facts.branchesHidden = { rows: all(".commits-row .commits-row-title").map((r) => r.textContent), hidden: q(".commits-hidden").textContent, on: q(".commits-hide").getAttribute("aria-checked") === "true", impact: impactTexts() };
  facts.branchesPanel = { toggle: q(".commits-mode") !== null, cards: all(".commits-slot").length, filterHidden: q(".commits-filter").hidden, guide: guide(), removed: [".commits-swap", ".commits-range-open", ".commits-save", ".commits-open-bar"].filter((selector) => q(selector) !== null) };
  facts.branches = { calls: reads() };
  click(tabNamed("Pull requests"));
  await tick();
  facts.pulls = { calls: reads(), rows: all(".commits-row").length, title: all(".commits-row-title").map((r) => r.textContent), toggle: q(".commits-mode") !== null, cards: all(".commits-slot").length, filterHidden: q(".commits-filter").hidden, guide: guide() };
  click(tabNamed("History"));
  await tick();
  facts.historyHide = { on: q(".commits-hide").getAttribute("aria-checked") === "true", rows: all(".commits-row").length, filterHidden: q(".commits-filter").hidden };
  click(tabNamed("Pull requests"));
  await tick();
  facts.pullsAgain = reads();

  await draw("words");
  await openPanel();
  const titles = () => all(".commits-row .commits-row-title").map((r) => r.textContent);
  facts.filtered = { on: q(".commits-hide").getAttribute("aria-checked") === "true", rows: titles(), hidden: q(".commits-hidden").textContent };
  q(".commits-hide").click();
  await tick();
  facts.filtered.off = { rows: titles(), hidden: q(".commits-hidden").textContent, docs: rowFor("Docs only").querySelector(".commits-impact").textContent, bump: rowFor("Version bump").querySelector(".commits-impact").textContent };
  click(modeButton("range"));
  click(rowFor("Docs only"));
  click(rowFor("Version bump"));
  q(".commits-hide").click();
  await tick();
  facts.filtered.pickedEmpty = { rows: titles(), hidden: q(".commits-hidden").textContent, badges: endBadges() };
  click(q(".commits-slot.first .commits-slot-clear"));
  await tick();
  facts.filtered.toOnly = titles();

  await draw("main");
  await openPanel();
  click(rowFor("Root"));
  await tick();
  facts.pending = { note: guide(), opened: ranges().length, picked: all(".commits-row.picked").length, busy: q(".canvas-loading").hidden };
  click(rowFor("Older"));
  await tick();
  facts.pending.after = { note: guide(), opened: ranges().length };

  await draw("main");
  const widthOfTree = () => q(".tree").getBoundingClientRect().width;
  const dragTree = (dx) => { const node = q(".panel-resizer-tree"); const fire = (type, x) => node.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, bubbles: true })); fire("pointerdown", 500); fire("pointermove", 500 + dx); fire("pointerup", 500 + dx); };
  const stored = () => JSON.parse(localStorage.getItem("recognizer.panel-widths"));
  await openPanel();
  const start = widthOfTree();
  dragTree(60);
  await tick();
  const wider = widthOfTree();
  dragTree(5000);
  await tick();
  const most = widthOfTree();
  dragTree(-5000);
  await tick();
  const least = widthOfTree();
  click(q(".rail-files"));
  await tick();
  const files = widthOfTree();
  dragTree(5000);
  await tick();
  const filesMax = widthOfTree();
  dragTree(-5000);
  await tick();
  const filesMin = widthOfTree();
  facts.resize = { grew: wider > start, mostIsMax: most, leastIsMin: least, filesBackToOwn: files < start, filesMax, filesMin, stored: stored() };
  const keptWidths = localStorage.getItem("recognizer.panel-widths");
  drawn.dispose();
  host.replaceChildren();
  footer.replaceChildren();
  drawn = await drawRecording(host, RECS.main, { until: "base", hostEvents: "later", answer: pageAnswers(RECS.main) });
  localStorage.setItem("recognizer.panel-widths", keptWidths);
  await tick();
  await openPanel();
  facts.resize.restored = q(".tree").getBoundingClientRect().width;

  const filterFacts = () => {
    const row = q(".commits-filter").getBoundingClientRect();
    const label = q(".commits-hide-text");
    const count = q(".commits-hidden");
    const countBox = count.getBoundingClientRect();
    return {
      aboveTabs: row.bottom <= q(".commits-tabs").getBoundingClientRect().top,
      belowGuide: row.top >= q(".commits-summary").getBoundingClientRect().bottom,
      label: label.textContent,
      oneLine: label.getBoundingClientRect().height <= q(".commits-hide").getBoundingClientRect().height + 8,
      count: count.textContent,
      countOnRow: count.textContent === "" || (countBox.top >= row.top && countBox.bottom <= row.bottom),
      on: q(".commits-hide").getAttribute("aria-checked") === "true",
      rows: all(".commits-row .commits-row-title").map((r) => r.textContent),
    };
  };
  await draw("main");
  await openPanel();
  facts.filterHistory = filterFacts();
  click(tabNamed("Branches"));
  await tick();
  facts.filterBranches = filterFacts();
  facts.filterBranchesMain = rowFor("main").querySelector(".commits-impact-count").textContent;
  click(tabNamed("Pull requests"));
  await tick();
  facts.filterPulls = filterFacts();
  click(q(".commits-hide-text"));
  await tick();
  facts.filterPullsOff = filterFacts();
  click(tabNamed("History"));
  await tick();
  facts.filterHistoryOff = filterFacts();
  click(tabNamed("Branches"));
  await tick();
  facts.filterBranchesOff = filterFacts();

  await draw("docsOnly");
  await openPanel();
  click(tabNamed("Pull requests"));
  await tick();
  facts.filterEmpty = { notice: q(".commits-notice") && q(".commits-notice").textContent, rows: all(".commits-row").length, count: q(".commits-hidden").textContent };

  for (const status of ["missing", "signed-out", "failed"]) {
    await draw("gh_" + status);
    await openPanel();
    click(tabNamed("Pull requests"));
    await tick();
    facts["gh_" + status] = { notice: q(".commits-notice") && q(".commits-notice").textContent, rows: all(".commits-row").length };
    click(tabNamed("History"));
    await tick();
    facts["gh_" + status].history = all(".commits-row").length;
    click(tabNamed("Branches"));
    await tick();
    facts["gh_" + status].branches = all(".commits-row").length;
  }

  const slow = gate((op) => ["history.list", "history.branches", "history.pulls"].includes(op));
  await draw("main", { hold: slow.hold });
  click(q(".rail-commits"));
  await tick();
  const listLoading = () => ({ text: q(".commits-loading") === null ? null : q(".commits-loading").textContent, spinner: q(".commits-list .spinner") !== null, rows: all(".commits-row").length });
  facts.listLoading = { history: listLoading() };
  click(tabNamed("Branches"));
  await tick();
  facts.listLoading.branches = listLoading();
  click(tabNamed("Pull requests"));
  await tick();
  facts.listLoading.prs = listLoading();
  click(tabNamed("History"));
  await slow.release();
  await tick();
  facts.listLoading.after = listLoading();

  await draw("main");
  await openPanel();
  click(q(".rail-commits"));
  await tick();
  click(q(".rail-commits"));
  await tick();
  facts.reopened = reads();

  await draw("failing");
  await openPanel();
  facts.failing = q(".commits-notice").textContent;
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "the Commits panel in a real browser",
  () => {
    let f = {} as Facts;

    beforeAll(async () => {
      const recordings = {
        main: await recorded({ stages: () => [stage("base")] }),
        words: await recorded({
          steps: WORDS_STEPS,
          branches: false,
          stages: () => [stage("base")],
        }),
        docsOnly: await recorded({
          onlyDocsPull: true,
          stages: () => [stage("base")],
        }),
        gh_missing: await recorded({
          gh: { mode: "missing" },
          stages: () => [stage("base")],
        }),
        "gh_signed-out": await recorded({
          gh: { mode: "signed-out" },
          stages: () => [stage("base")],
        }),
        gh_failed: await recorded({
          gh: { mode: "failed", detail: "rate limited" },
          stages: () => [stage("base")],
        }),
        failing: await recorded({
          branches: false,
          stages: () => [
            stage("base", (root) =>
              root.repositories.fail(
                root.repository,
                "log",
                "fatal: not a git repository",
              ),
            ),
          ],
        }),
      };

      f = await collectFacts<Facts>(
        pageHarness(recordings, BODY),
        "commits-panel-lists",
      );
    }, scaledTimeout(240_000));

    it("raises no error while the panel is driven", () => {
      expect(f.errors).toEqual([]);
    });

    it("puts the Commits button directly under Files on the rail and loads nothing until the panel opens", () => {
      expect(f.railLabels).toEqual([
        "Files",
        "Commits",
        "Views",
        "Notes",
        "Scan",
        "Findings",
        "Setup",
        "Settings",
      ]);
      expect(f.mounted).toEqual({ history: 0, branches: 0, pullRequests: 0 });
    });

    it("opens the panel on the rail click and loads History and Branches once, never the pull requests", () => {
      expect(f.opened.open).toBe(true);
      expect(f.opened.display).not.toBe("none");
      expect(f.opened.calls).toEqual({
        history: 1,
        branches: 1,
        pullRequests: 0,
      });
      expect(f.opened.rows).toBe(5);
      expect(f.opened.branch).toBe("main");
      expect(f.opened.chips).toEqual(["main", "v0.1.0"]);
    });

    it("hides branches and pull requests with no file on the canvas by default, keeps main, counts them, and shows the bold count with squares and the not-on-the-canvas line", () => {
      expect(f.branchesHidden.on).toBe(true);
      expect(f.branchesHidden.rows).toEqual(["main", "feature/x"]);
      expect(f.branchesHidden.hidden).toBe("1 hidden");
      expect(f.branchesPanel.filterHidden).toBe(false);
      expect(f.branchesHidden.impact).toEqual([
        { count: "no files", marks: [], other: null },
        {
          count: "3 files",
          marks: ["added1", "modified1", "removed1"],
          other: "+1 not on the canvas",
        },
      ]);
      expect(f.branches.calls.pullRequests).toBe(0);
      expect(f.pulls.calls.pullRequests).toBe(1);
      expect(f.pulls.rows).toBe(1);
      expect(f.pulls.title).toEqual(["#9 Gift cards"]);
      expect(f.pullsAgain.pullRequests).toBe(1);
      expect(f.historyHide).toEqual({
        on: true,
        rows: 5,
        filterHidden: false,
      });
    });

    it("hides rows with no files on the canvas on History, keeps the held ends and the unknown rows, and counts them", () => {
      expect(f.filtered.on).toBe(true);
      expect(f.filtered.rows).toEqual(["Newest", "Root"]);
      expect(f.filtered.hidden).toBe("2 hidden");
      expect(f.filtered.off.rows).toEqual([
        "Newest",
        "Docs only",
        "Version bump",
        "Root",
      ]);
      expect(f.filtered.off.hidden).toBe("");
      expect(f.filtered.off.docs).toBe("no files+1 not on the canvas");
      expect(f.filtered.off.bump).toBe("no files");
      expect(f.filtered.pickedEmpty).toEqual({
        rows: ["Newest", "Docs only", "Version bump", "Root"],
        hidden: "",
        badges: ["Docs only:Last", "Version bump:First"],
      });
      expect(f.filtered.toOnly).toEqual(["Newest", "Docs only", "Root"]);
    });

    it("refuses a root commit with its note, opens nothing and holds nothing until the next click", () => {
      expect(f.pending.note).toBe("no parent commit");
      expect(f.pending.opened).toBe(0);
      expect(f.pending.picked).toBe(0);
      expect(f.pending.busy).toBe(true);
      expect(f.pending.after).toEqual({
        note: "Click a commit to see what it changed.",
        opened: 1,
      });
    });

    it("drags the left column's edge within 260 and 640 for Commits, keeps the Files limits at 200 and 480 and restores the stored width", () => {
      expect(f.resize.grew).toBe(true);
      expect(f.resize.mostIsMax).toBe(640);
      expect(f.resize.leastIsMin).toBe(260);
      expect(f.resize.filesBackToOwn).toBe(true);
      expect(f.resize.filesMax).toBe(480);
      expect(f.resize.filesMin).toBe(200);
      expect(f.resize.stored.commits).toBe(260);
      expect(f.resize.restored).toBe(f.resize.stored.commits);
    });

    it("puts one filter row above the tabs and below the guide on every tab, on one line with the tab's noun and the count on the same row", () => {
      for (const tab of [f.filterHistory, f.filterBranches, f.filterPulls]) {
        expect(tab.aboveTabs).toBe(true);
        expect(tab.belowGuide).toBe(true);
        expect(tab.oneLine).toBe(true);
        expect(tab.countOnRow).toBe(true);
      }

      expect(f.filterHistory.label).toBe("Hide commits with nothing to show");
      expect(f.filterBranches.label).toBe("Hide branches with nothing to show");
      expect(f.filterPulls.label).toBe(
        "Hide pull requests with nothing to show",
      );
    });

    it("counts what each tab hides and keeps main while its row says no files", () => {
      expect(f.filterBranches.rows).toEqual(["main", "feature/x"]);
      expect(f.filterBranches.count).toBe("1 hidden");
      expect(f.filterBranchesMain).toBe("no files");
      expect(f.filterPulls.rows).toEqual(["#9 Gift cards"]);
      expect(f.filterPulls.count).toBe("1 hidden");
    });

    it("keeps one filter state across tabs and toggles it from the label", () => {
      expect(f.filterPulls.on).toBe(true);

      for (const tab of [
        f.filterPullsOff,
        f.filterHistoryOff,
        f.filterBranchesOff,
      ]) {
        expect(tab.on).toBe(false);
        expect(tab.count).toBe("");
      }

      expect(f.filterBranchesOff.rows).toEqual(["main", "feature/x", "spike"]);
      expect(f.filterPullsOff.rows).toEqual(["#9 Gift cards", "#10 Docs only"]);
    });

    it("says nothing here touches the canvas when the filter leaves a tab empty", () => {
      expect(f.filterEmpty).toEqual({
        notice: "Nothing here touches the canvas.",
        rows: 0,
        count: "1 hidden",
      });
    });

    it("on Branches and Pull requests shows no toggle and no cards, names the default branch and shows the filter row", () => {
      expect(f.branchesPanel.cards).toBe(0);
      expect(f.branchesPanel.guide).toBe(
        "Each branch shows what it changes against main.",
      );
      expect(f.pulls.cards).toBe(0);
      expect(f.pulls.filterHidden).toBe(false);
      expect(f.pulls.guide).toBe(
        "Each pull request shows what it changes against main.",
      );
    });

    it("shows a spinner with Loading commits, branches and pull requests while an empty list loads, then the rows", () => {
      expect(f.listLoading.history).toEqual({
        text: "Loading commits",
        spinner: true,
        rows: 0,
      });
      expect(f.listLoading.branches.text).toBe("Loading branches");
      expect(f.listLoading.branches.spinner).toBe(true);
      expect(f.listLoading.prs.text).toBe("Loading pull requests");
      expect(f.listLoading.prs.spinner).toBe(true);
      expect(f.listLoading.after).toEqual({
        text: null,
        spinner: false,
        rows: 5,
      });
    });

    it("shows the gh text in the pull requests tab with no rows while History and Branches still list", () => {
      expect(f.gh_missing.notice).toBe(
        "Pull requests need the GitHub CLI (gh). Install it from cli.github.com, then reopen this tab.",
      );
      expect(f["gh_signed-out"].notice).toBe(
        "Sign in to the GitHub CLI with gh auth login, then reopen this tab.",
      );
      expect(f.gh_failed.notice).toBe("rate limited");

      for (const key of ["gh_missing", "gh_signed-out", "gh_failed"] as const) {
        expect(f[key].rows).toBe(0);
        expect(f[key].history).toBe(5);
        expect(f[key].branches).toBe(2);
      }
    });

    it("loads each list again when the panel is closed and reopened", () => {
      expect(f.reopened).toEqual({ history: 2, branches: 2, pullRequests: 0 });
    });

    it("shows a history error as the notice", () => {
      expect(f.failing).toBe(
        "Could not read the history: fatal: not a git repository",
      );
    });
  },
);
