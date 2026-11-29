import { beforeAll, describe, expect, it, vi } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import {
  apply,
  buildMain,
  lines,
  pageHarness,
  recorded,
  stage,
} from "../commits-panel-recordings";

vi.mock("../../../cli/src/serve/history-channel", async () => {
  const module = await import("../../../cli/test/support/in-process-history");

  return module.historyChannelModule;
});

const BODY = `
  const S = RECS.spin.shas;
  const short = (name) => S[name].slice(0, 7);
  const loadingNow = () => ({ text: q(".canvas-loading").hidden ? null : q(".canvas-loading").textContent, spinner: !q(".canvas-loading").hidden && q(".canvas-loading .spinner") !== null, rowSpinners: all(".commits-row .commits-row-busy").length, busyTitles: all(".commits-row").filter((r) => r.querySelector(".commits-row-busy")).map((r) => r.querySelector(".commits-row-title").textContent) });
  const spin = gate((op) => op === "view.range", false);
  await draw("spin", { hold: spin.hold });
  await openPanel();
  spin.state.on = true;
  facts.spin = { start: loadingNow() };
  click(rowFor("Middle"));
  await tick();
  facts.spin.commit = loadingNow();
  facts.spin.commitRowIcon = rowFor("Middle").querySelector("svg.spinner-icon") !== null;
  await spin.release();
  facts.spin.commitDone = loadingNow();
  facts.spin.commitDoneIcon = rowFor("Middle").querySelector(".commits-row-busy") === null && rowFor("Middle").querySelector("svg") !== null;
  click(modeButton("range"));
  click(rowFor("Newest"));
  await tick();
  facts.spin.rangeHalf = loadingNow();
  click(rowFor("Older"));
  await tick();
  facts.spin.range = loadingNow();
  await spin.release();
  facts.spin.rangeDone = loadingNow();
  click(tabNamed("Branches"));
  await tick();
  click(rowFor("feature/x"));
  await tick();
  facts.spin.branch = loadingNow();
  await spin.release();
  facts.spin.branchDone = loadingNow();
  facts.spin.branchCall = ranges().at(-1);
  click(tabNamed("Pull requests"));
  await tick();
  click(rowFor("Gift cards"));
  await tick();
  facts.spin.pull = loadingNow();
  await spin.release();
  facts.spin.pullDone = loadingNow();
  facts.spin.pullCall = ranges().at(-1);
  click(tabNamed("History"));
  click(modeButton("one"));
  drawn.release("diffFails");
  click(rowFor("Oldest"));
  await tick();
  await spin.release();
  facts.spin.unavailable = loadingNow();

  await draw("main");
  await openPanel();
  const rowsOf = () => titlesOf(".commits-row");
  const sawLoading = [];
  const watcher = new MutationObserver(() => { if (q(".commits-loading") !== null) sawLoading.push(true); });
  watcher.observe(host, { childList: true, subtree: true });
  const historyBefore = sentOps("history.list").length;
  drawn.release("newCommit");
  emit("git-changed");
  await tick();
  facts.refreshed = { rows: rowsOf(), loading: sawLoading.length, reads: sentOps("history.list").length - historyBefore };

  click(modeButton("range"));
  await tick();
  click(rowFor("Brand new"));
  click(rowFor("Oldest"));
  await tick();
  const rangeShade = () => ({ first: slotText("first"), last: slotText("last"), shaded: titlesOf(".commits-row.shaded"), badges: endBadges() });
  const rangeHeld = rangeShade();
  emit("git-changed");
  await tick();
  facts.rangeKept = { before: rangeHeld, after: rangeShade() };
  drawn.release("reset");
  emit("git-changed");
  await tick();
  facts.rangeLastGone = { first: slotText("first"), last: slotText("last") };
  drawn.release("again");
  emit("git-changed");
  await tick();

  const scroller = () => q(".commits-list");
  scroller().style.flex = "none";
  scroller().style.height = "60px";
  scroller().style.overflow = "auto";
  scroller().scrollTop = 20;
  const scrollBefore = scroller().scrollTop;
  emit("git-changed");
  await tick();
  facts.scrollKept = { before: scrollBefore, after: scroller().scrollTop };
  watcher.disconnect();

  click(q(".rail-commits"));
  await tick();
  const closedBefore = reads();
  emit("git-changed");
  emit("tauri://focus");
  await tick();
  facts.closedQuiet = { before: closedBefore, after: reads() };
  click(q(".rail-commits"));
  await tick();
  const reopenedBefore = reads();
  emit("git-changed");
  await tick();
  const reopenedAfter = reads();
  facts.reopenedOnce = { history: reopenedAfter.history - reopenedBefore.history, branches: reopenedAfter.branches - reopenedBefore.branches };

  const pulls = gate((op) => op === "history.pulls", false);
  await draw("main", { hold: pulls.hold });
  await openPanel();
  const focusHistoryBefore = reads().pullRequests;
  emit("tauri://focus");
  await tick();
  facts.focusOnHistory = reads().pullRequests - focusHistoryBefore;
  click(tabNamed("Pull requests"));
  await tick();
  const prsBefore = reads().pullRequests;
  facts.noButtonElsewhere = { historyTab: false, branchesTab: false };
  emit("tauri://focus");
  await tick();
  facts.focusOnPrs = { reads: reads().pullRequests - prsBefore, loading: q(".commits-loading") !== null, rows: all(".commits-row").length };
  const pressBefore = reads().pullRequests;
  pulls.state.on = true;
  const refreshButton = () => q(".commits-refresh");
  const buttonState = () => ({ present: refreshButton() !== null, disabled: refreshButton() !== null && refreshButton().disabled, spinner: refreshButton() !== null && refreshButton().querySelector(".spinner") !== null, icon: refreshButton() !== null && refreshButton().querySelector("svg.i") !== null, label: refreshButton() === null ? null : refreshButton().getAttribute("aria-label"), loading: q(".commits-loading") !== null, rows: all(".commits-row").length });
  facts.buttonIdle = buttonState();
  click(refreshButton());
  await tick();
  facts.buttonBusy = buttonState();
  emit("tauri://focus");
  click(refreshButton());
  await tick();
  facts.busyReads = reads().pullRequests - pressBefore;
  await pulls.release();
  facts.buttonDone = buttonState();
  click(tabNamed("History"));
  await tick();
  facts.noButtonElsewhere.historyTab = q(".commits-refresh") === null;
  click(tabNamed("Branches"));
  await tick();
  facts.noButtonElsewhere.branchesTab = q(".commits-refresh") === null;

  await draw("main");
  await openPanel();
  drawn.release("logFails");
  emit("git-changed");
  await tick();
  facts.failedRefresh = { rows: titlesOf(".commits-row"), notice: q(".commits-notice") !== null };

  const race = gate((op) => op === "history.list");
  await draw("race", { hold: race.hold });
  click(q(".rail-commits"));
  await tick();
  drawn.release("raceNew");
  emit("git-changed");
  await tick();
  race.held[1]();
  await tick();
  race.held[0]();
  await tick();
  facts.raced = titlesOf(".commits-row");
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "the Commits panel in a real browser",
  () => {
    let f = {} as Facts;
    let s = {} as Record<string, string>;
    let feature = "";

    beforeAll(async () => {
      const main = await recorded({
        stages: (world) => [
          stage("base"),
          stage("newCommit", (root) => {
            apply(root, {
              subject: "Brand new",
              at: 1700000500,
              changes: [{ path: "p/a.py", text: lines(12, "a") }],
            });
          }),
          stage("reset", (root) =>
            root.repositories.checkout(
              root.repository,
              "main",
              world.shas.Newest,
            ),
          ),
          stage("again", (root) => {
            apply(root, {
              subject: "Brand new",
              at: 1700000501,
              changes: [{ path: "p/a.py", text: lines(12, "a") }],
            });
          }),
          stage("logFails", (root) =>
            root.repositories.fail(
              root.repository,
              "log",
              "fatal: bad object HEAD",
            ),
          ),
        ],
      });
      const spin = await recorded({
        stages: () => [
          stage("base"),
          stage("diffFails", (root) =>
            root.repositories.fail(
              root.repository,
              "diff",
              "fatal: bad revision",
            ),
          ),
        ],
      });
      const race = await recorded({
        stages: () => [
          stage("base"),
          stage("raceNew", (root) => {
            buildMain(root, [
              {
                subject: "Raced new",
                changes: [{ path: "p/a.py", text: lines(8, "a") }],
              },
            ]);
          }),
        ],
      });

      s = spin.shas as Record<string, string>;
      feature = spin.feature as string;
      f = await collectFacts<Facts>(
        pageHarness({ main, spin, race }, BODY),
        "commits-panel-refresh",
      );
    }, scaledTimeout(240_000));

    const short = (name: string) => (s[name] as string).slice(0, 7);

    it("shows the canvas spinner with the labelled text from the click until the change view is drawn, then removes it", () => {
      expect(f.spin.start).toEqual({
        text: null,
        spinner: false,
        rowSpinners: 0,
        busyTitles: [],
      });
      expect(f.spin.commit.text).toBe(`Loading commit ${short("Middle")}`);
      expect(f.spin.commit.spinner).toBe(true);
      expect(f.spin.commitDone.text).toBeNull();
      expect(f.spin.commitDone.spinner).toBe(false);
      expect(f.spin.rangeHalf.text).toBeNull();
      expect(f.spin.range.text).toBe(
        `Loading range ${short("Older")} to ${short("Newest")}`,
      );
      expect(f.spin.branch.text).toBe("Loading branch feature/x");
      expect(f.spin.branchDone.text).toBeNull();
      expect(f.spin.pull.text).toBe("Loading pull request #9");
      expect(f.spin.pullDone.text).toBeNull();
    });

    it("removes the canvas spinner when the open fails", () => {
      expect(f.spin.unavailable.text).toBeNull();
      expect(f.spin.unavailable.rowSpinners).toBe(0);
    });

    it("turns the clicked row's icon into a spinner while loading and back after", () => {
      expect(f.spin.commit.rowSpinners).toBe(1);
      expect(f.spin.commit.busyTitles).toEqual(["Middle"]);
      expect(f.spin.commitRowIcon).toBe(true);
      expect(f.spin.commitDone.rowSpinners).toBe(0);
      expect(f.spin.commitDoneIcon).toBe(true);
      expect(f.spin.range.busyTitles).toEqual(["Newest"]);
      expect(f.spin.branch.busyTitles).toEqual(["feature/x"]);
      expect(f.spin.pull.busyTitles).toEqual(["#9 Gift cards"]);
    });

    it("opens a branch from its merge base to its head and a pull request from its merge base to its head sha", () => {
      expect(f.spin.branchCall).toBe(`${s.Older}..feature/x`);
      expect(f.spin.pullCall).toBe(`${s.Older}..${feature}`);
    });

    it("refreshes History in place on a git change with no loading state and one more read", () => {
      expect(f.refreshed.rows[0]).toBe("Brand new");
      expect(f.refreshed.rows).toHaveLength(6);
      expect(f.refreshed.loading).toBe(0);
      expect(f.refreshed.reads).toBe(1);
    });

    it("keeps both range ends and the shading across a refresh that still lists them", () => {
      expect(f.rangeKept.before.badges).toHaveLength(2);
      expect(f.rangeKept.before.shaded.length).toBeGreaterThan(0);
      expect(f.rangeKept.after).toEqual(f.rangeKept.before);
    });

    it("keeps First and empties Last when the last commit is gone after a refresh", () => {
      expect(f.rangeKept.before.last).not.toBe("click a commit");
      expect(f.rangeLastGone.first).toBe(f.rangeKept.before.first);
      expect(f.rangeLastGone.last).toBe("click a commit");
    });

    it("keeps the list's scroll position across a refresh", () => {
      expect(f.scrollKept.before).toBeGreaterThan(0);
      expect(f.scrollKept.after).toBe(f.scrollKept.before);
    });

    it("reads nothing on a git change or focus with the panel closed, and one refresh per change once reopened", () => {
      expect(f.closedQuiet.after).toEqual(f.closedQuiet.before);
      expect(f.reopenedOnce).toEqual({ history: 1, branches: 1 });
    });

    it("reads pull requests once on focus only while the Pull requests tab is showing, with no loading state", () => {
      expect(f.focusOnHistory).toBe(0);
      expect(f.focusOnPrs).toEqual({ reads: 1, loading: false, rows: 1 });
    });

    it("shows the refresh button only on the Pull requests tab, with a spinner and disabled while a read is in flight", () => {
      expect(f.buttonIdle).toEqual({
        present: true,
        disabled: false,
        spinner: false,
        icon: true,
        label: "Refresh pull requests",
        loading: false,
        rows: 1,
      });
      expect(f.buttonBusy.spinner).toBe(true);
      expect(f.buttonBusy.disabled).toBe(true);
      expect(f.buttonBusy.icon).toBe(false);
      expect(f.buttonBusy.loading).toBe(false);
      expect(f.buttonBusy.rows).toBe(1);
      expect(f.busyReads).toBe(1);
      expect(f.buttonDone.spinner).toBe(false);
      expect(f.buttonDone.icon).toBe(true);
      expect(f.noButtonElsewhere).toEqual({
        historyTab: true,
        branchesTab: true,
      });
    });

    it("keeps the earlier rows when a refresh read fails", () => {
      expect(f.failedRefresh.rows).toHaveLength(5);
      expect(f.failedRefresh.notice).toBe(false);
    });

    it("leaves the refresh's rows when the initial reply lands after the refresh's", () => {
      expect(f.raced).toEqual(["Raced new"]);
    });
  },
);
