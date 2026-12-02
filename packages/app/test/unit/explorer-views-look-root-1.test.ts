import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { PRELUDE, scenario } from "../look-views-support";

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
const facts = { commit };
const itemOf = (m, name) => m.all(".view-item").find((n) => n.querySelector(".view-item-name").textContent === name);
const staleFile = viewText([pick("app/hub.py"), pick("lib/c.py"), pick("lib/deleted.py")], "old1234");
const documents = { old1234: [OLD_DOCUMENT] };
const renames = [{ from: "lib/deleted.py", to: "lib/e.py" }];

(async () => {
  const one = await mount({});
  const shown = (selector) => { const node = one.q(selector); return node !== null && getComputedStyle(node).display !== "none"; };
  facts.freshOverlays = { menu: shown(".view-menu"), dialog: shown(".view-dialog") };
  facts.emptyStart = { count: one.count(), view: one.q(".view-name").textContent, published: one.published().length, spinnerDisplay: getComputedStyle(one.q(".canvas-busy")).display, menuEmpty: (click(one.q(".view-list")), one.q(".view-menu").textContent) };
  click(one.q(".view-list"));
  click(one.q('.tree .row[data-path="app"] .reye'));
  await tick();
  facts.afterPutOn = one.last();
  click(one.q(".view-save"));
  facts.dialog = { labels: one.all(".view-dialog label .view-field-label").map((n) => n.textContent), hint: one.q(".view-dialog .view-field-description").placeholder, disabled: one.q(".view-confirm").disabled };
  typeInto(one.q(".view-dialog .view-field-name"), "overview");
  facts.stillDisabled = one.q(".view-confirm").disabled;
  typeInto(one.q(".view-dialog .view-field-description"), "the app folder");
  facts.enabled = !one.q(".view-confirm").disabled;
  click(one.q(".view-confirm"));
  await tick();
  const saved = one.world.files.get("overview");
  const parsedSaved = parseViewFile(saved);
  const view = parsedSaved.ok ? parsedSaved.view : null;
  facts.saved = { valid: parsedSaved.ok, steps: view && view.steps, commit: view && view.commit, description: view && view.description, text: saved };
  facts.nameAfterSave = one.q(".view-name").textContent;
  facts.currentAfterSave = one.last();

  click(one.q('.tree .row[data-path="app"] .reye'));
  await tick();
  facts.cleared = one.count();
  click(one.q(".view-list"));
  facts.menu = one.all(".view-item").map((n) => n.textContent);
  click(one.q(".view-item"));
  await tick();
  facts.reopened = { count: one.count(), footer: one.countText(), name: one.q(".view-name").textContent };

  click(one.q(".box .box-body"));
  await tick();
  facts.selection = one.last().selection;
  click(one.q(".view-back"));
  await tick();
  facts.afterBackSelection = { current: one.last().selection, selected: one.selected() };
  click(one.q(".view-forward"));
  await tick();
  facts.afterForwardSelection = { current: one.last().selection, selected: one.selected() };
  click(one.q(".view-back"));
  click(one.q(".view-back"));
  await tick();
  facts.afterTwoBack = { count: one.count(), modules: one.last().modules };
  click(one.q(".view-forward"));
  await tick();
  facts.afterForward = { count: one.count(), modules: one.last().modules };
  click(one.q('.frame-label[data-kind="folder"][data-id="app"]'));
  await tick();
  key("z");
  await tick();
  facts.afterFold = one.last().folded;
  key("z");
  await tick();
  facts.afterUnfold = one.last().folded;
  facts.copyDisabled = one.q(".view-copy").disabled;
  click(one.q(".view-copy"));
  await tick();
  facts.copied = [...copied];
  facts.copyNote = one.posted().at(-1);

  one.world.edit("overview", viewText([pick("app/hub.py"), pick("app/a.py"), pick("lib/d.py")], commit));
  await tick();
  facts.agentEdit = one.count();
  one.world.edit("overview", "{nope");
  await tick();
  facts.invalidEdit = { count: one.count(), notice: one.posted().join(" | ") };
  const postedBefore = one.posted().length;
  one.world.edit("overview", viewText([pick("app/hub.py")], commit));
  await tick();
  facts.retried = { count: one.count(), quiet: one.posted().length === postedBefore };
  one.world.edit("overview", null);
  await tick();
  facts.deleted = { count: one.count(), name: one.q(".view-name").textContent, notice: one.posted().join(" | ") };
  click(one.q(".view-back"));
  await tick();
  facts.backToDeleted = one.q(".view-name").textContent.trim();

  const two = await mount({ stale: staleFile, stale2: staleFile, current: viewText([pick("app/hub.py")], commit) }, { documents, renames });
  click(two.q(".view-list"));
  const kidsBefore = two.canvasKids();
  click(itemOf(two, "stale"));
  await tick(3);
  facts.stale = { panel: two.q(".stale-panel") !== null, kids: two.canvasKids() === kidsBefore, count: two.count(), tray: two.tray(), badge: two.badge() };
  click(two.q(".view-list"));
  click(itemOf(two, "stale"));
  await tick(3);
  facts.reopened2 = { tray: two.tray().length, scans: two.asked("view.staleness", (a) => JSON.parse(a.text).commit === "old1234"), renames: two.asked("view.renames") };
  two.update();
  await tick(3);
  const updated = JSON.parse(two.world.files.get("stale"));
  facts.updated = { steps: updated.steps, commit: updated.commit, tray: two.tray(), badge: two.badge(), count: two.count(), valid: parseViewFile(two.world.files.get("stale")).ok };

  click(two.q(".view-list"));
  click(itemOf(two, "stale2"));
  await tick(3);
  facts.second = two.tray();
  two.update();
  await tick(3);
  const dropped = JSON.parse(two.world.files.get("stale2"));
  facts.droppedUpdate = { steps: dropped.steps, commit: dropped.commit, tray: two.tray() };

  click(two.q(".view-list"));
  click(itemOf(two, "current"));
  await tick(3);
  facts.currentView = two.tray();
  facts.currentViewOpened = two.q(".view-name").textContent.trim();

  const mixed = await mount({ one: staleFile, two: viewText([pick("app/hub.py"), pick("lib/deleted.py")], "old1234"), now: viewText([pick("app/hub.py")], commit) }, { documents });
  for (const name of ["one", "two", "now"]) {
    click(mixed.q(".view-list"));
    click(itemOf(mixed, name));
    await tick(3);
  }
  facts.mixed = mixed.tray();

  let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  const three = await mount({ late: staleFile }, { documents }, { hold: (command, args) => command === "core_call" && args.op === "view.staleness" && JSON.parse(args.args.text).commit === "old1234" ? gate : undefined });
  click(three.q(".view-list"));
  click(three.q(".view-item"));
  await tick(3);
  facts.late = { count: three.count(), tray: three.tray().length };
  release();
  await tick(3);
  facts.lateDone = three.tray();

  const rowsFile = (extra, module = "app/a.py") => JSON.stringify({ schema_version: 4, description: "d", commit, ...extra, steps: [{ kind: "pick", module }] }, null, 2) + "\\n";
  const long = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty ".repeat(6);
  const rowsPanel = await mount({
    titled: rowsFile({ title: "Titled view", description: long, notes: [{ module: "app/a.py", text: "x", by: "Ken" }] }),
    quiet: rowsFile({ title: "Quiet view" }),
    plain: rowsFile({}),
    changed: rowsFile({ title: "Changed view", change: { base: "a".repeat(40), head: "b".repeat(40) }, notes: [{ module: "app/a.py", text: "x", by: "Ken" }, { module: "app/hub.py", text: "y", by: "Ken" }] }),
    broken: rowsFile({ title: "Broken view" }, "app/missing.py"),
    bad: "{nope",
  });
  click(rowsPanel.q(".rail-views"));
  await tick(2);
  click(rowsPanel.all(".views-row").find((r) => r.dataset.view === "titled"));
  await tick(2);
  const rowIn = (name) => rowsPanel.all(".views-row").find((r) => r.dataset.view === name);
  const classesOf = (row) => [...row.children].map((c) => c.className);
  const probe = (css) => { const n = document.createElement("i"); n.style.color = css; n.style.backgroundColor = css; n.style.borderColor = css; document.body.append(n); const c = getComputedStyle(n).color; n.remove(); return c; };
  const open = rowIn("titled");
  const openStyle = getComputedStyle(open);
  const description = open.querySelector(".views-row-description");
  const lineHeight = parseFloat(getComputedStyle(description).lineHeight);
  const rowPair = rowsPanel.all(".views-row");
  facts.rows = {
    titledOrder: classesOf(open),
    clamp: getComputedStyle(description).webkitLineClamp,
    clampedLines: Math.round(description.getBoundingClientRect().height / lineHeight),
    openBackground: openStyle.backgroundColor,
    openBorder: openStyle.borderTopColor,
    openTitle: getComputedStyle(open.querySelector(".views-row-title")).color,
    openBefore: getComputedStyle(open, "::before").content,
    selection: probe("var(--sel)"),
    chips: rowsPanel.all(".views-panel [class*='chip']").length,
    quietOrder: classesOf(rowIn("quiet")),
    plainOrder: classesOf(rowIn("plain")),
    plainTitle: rowIn("plain").querySelector(".views-row-title").textContent,
    changedMeta: rowIn("changed").querySelector(".views-row-meta").textContent,
    invalidTag: rowIn("bad").tagName,
    invalidOrder: classesOf(rowIn("bad")),
    staleOrder: classesOf(rowIn("broken")),
    padding: openStyle.padding,
    gap: Math.round(rowPair[1].getBoundingClientRect().top - rowPair[0].getBoundingClientRect().bottom),
  };

  live.dispose();
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("saved views in the explorer", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "explorer-views-root-1");
  }, scaledTimeout(180000));

  it("leads each Views panel row with the title and marks the open row without a glyph", () => {
    const r = f.rows;
    expect(r.titledOrder).toEqual([
      "views-row-title",
      "views-row-name",
      "views-row-description",
      "views-row-foot",
    ]);
    expect(r.clamp).toBe("3");
    expect(r.clampedLines).toBeLessThanOrEqual(3);
    expect(r.openBefore === "none" || r.openBefore === "normal").toBe(true);
    expect(r.openTitle).toBe(r.selection);
    expect(r.openBorder).toBe(r.selection);
    expect(r.openBackground).not.toBe("rgba(0, 0, 0, 0)");
    expect(r.chips).toBe(0);
    expect(r.quietOrder).toEqual([
      "views-row-title",
      "views-row-name",
      "views-row-description",
      "views-row-foot",
    ]);
    expect(r.plainOrder).toEqual([
      "views-row-title",
      "views-row-description",
      "views-row-foot",
    ]);
    expect(r.plainTitle).toBe("plain");
    expect(r.changedMeta).toBe("Changes aaaaaaa to bbbbbbb \u00b7 2 notes");
    expect(r.invalidTag).toBe("DIV");
    expect(r.invalidOrder).toEqual(["views-row-title", "views-row-reason"]);
    expect(r.staleOrder).toEqual([
      "views-row-title",
      "views-row-name",
      "views-row-description",
      "views-row-reason",
      "views-delete",
    ]);
  });

  it("(non-gating) pads each Views panel row 8px 10px with a 4px gap", () => {
    expect(f.rows.padding).toBe("8px 10px");
    expect(f.rows.gap).toBe(4);
  });

  it("opens on an empty canvas with an Untitled view and no saved views", () => {
    expect(f.emptyStart.count).toBe(0);
    expect(f.emptyStart.view).toBe("Untitled");
    expect(f.emptyStart.menuEmpty).toContain("No saved views");
    expect(f.emptyStart.published).toBeGreaterThan(0);
    expect(f.emptyStart.spinnerDisplay).toBe("none");
  });

  it("shows no menu or dialog in a fresh window", () => {
    expect(f.freshOverlays).toEqual({
      menu: false,
      dialog: false,
    });
  });

  it("saves a valid view file of picks at the scan's commit", () => {
    expect(f.dialog.labels).toEqual(["Name", "Title", "Description"]);
    expect(f.dialog.hint).toBe("What it shows");
    expect(f.dialog.disabled).toBe(true);
    expect(f.stillDisabled).toBe(true);
    expect(f.enabled).toBe(true);
    expect(f.saved.valid).toBe(true);
    expect(f.saved.steps).toEqual([
      { kind: "pick", module: "app/a.py" },
      { kind: "pick", module: "app/hub.py" },
    ]);
    expect(f.commit).toEqual(expect.any(String));
    expect(f.saved.commit).toBe(f.commit);
    expect(f.saved.description).toBe("the app folder");
    expect(f.saved.text.endsWith("\n")).toBe(true);
    expect(f.nameAfterSave).toBe("overview");
    expect(f.currentAfterSave.view).toBe("overview");
  });

  it("restores the canvas when the view is opened from the menu", () => {
    expect(f.cleared).toBe(0);
    expect(f.menu).toHaveLength(1);
    expect(f.menu[0]).toContain("overview");
    expect(f.menu[0]).toContain("the app folder");
    expect(f.reopened.count).toBe(2);
    expect(f.reopened.footer).toContain("2 of 5");
    expect(f.reopened.name).toBe("overview");
  });

  it("publishes the window state after each change", () => {
    expect(f.afterPutOn.modules).toEqual(["app/a.py", "app/hub.py"]);
    expect(f.afterPutOn.view).toBeNull();
    expect(f.selection).toEqual({ kind: "module", id: expect.any(String) });
  });

  it("walks back and forward over files and selection", () => {
    expect(f.afterBackSelection.current).toBeNull();
    expect(f.afterBackSelection.selected).toEqual([]);
    expect(f.afterForwardSelection.current).toEqual(f.selection);
    expect(f.afterForwardSelection.selected).toHaveLength(1);
    expect(f.afterTwoBack.count).toBe(0);
    expect(f.afterTwoBack.modules).toEqual([]);
    expect(f.afterForward.count).toBe(2);
  });

  it("publishes a folded folder and drops it on unfolding", () => {
    expect(f.afterFold).toEqual(["app"]);
    expect(f.afterUnfold).toEqual([]);
  });

  it("copies the link of the open view and names it", () => {
    expect(f.copyDisabled).toBe(false);
    expect(f.copied).toEqual(["recognizer://open?repo=%2Frepo&view=overview"]);
    expect(f.copyNote).toBe(
      "Copied recognizer://open?repo=%2Frepo&view=overview",
    );
  });

  it("applies an agent's edit without a click and keeps the canvas on an invalid one", () => {
    expect(f.agentEdit).toBe(3);
    expect(f.invalidEdit.count).toBe(3);
    expect(f.invalidEdit.notice).toContain("overview is not a valid view");
    expect(f.retried.count).toBe(1);
    expect(f.retried.quiet).toBe(true);
    expect(f.deleted.count).toBe(1);
    expect(f.deleted.name).toBe("Untitled");
    expect(f.deleted.notice).toContain("overview was deleted");
  });

  it("restores no view when Back reaches a step naming a deleted view", () => {
    expect(f.backToDeleted).toBe("Untitled");
  });

  it("opens a stale view drawing nothing on the canvas and posting one message with Update", () => {
    expect(f.stale.panel).toBe(false);
    expect(f.stale.kids).toBe(true);
    expect(f.stale.count).toBe(3);
    expect(f.stale.tray).toEqual([
      {
        text: "stale is out of date. Since old1234, deleted.py was renamed to e.py, 1 relation changed and d.py became relevant.",
        actions: ["Update"],
      },
    ]);
    expect(f.stale.badge).toEqual({ hidden: false, count: "1" });
  });

  it("compares the same pair once and posts once when the view is opened again", () => {
    expect(f.reopened2).toEqual({ tray: 1, scans: 1, renames: 1 });
  });

  it("updates the file with the rename followed and moves the commit, then withdraws the message", () => {
    expect(f.updated.valid).toBe(true);
    expect(f.updated.steps).toEqual([
      { kind: "pick", module: "app/hub.py" },
      { kind: "pick", module: "lib/c.py" },
      { kind: "pick", module: "lib/e.py" },
    ]);
    expect(f.updated.commit).toBe(f.commit);
    expect(f.updated.count).toBe(3);
    expect(f.updated.tray).toEqual([]);
    expect(f.updated.badge.hidden).toBe(true);
  });

  it("follows the rename on Update for a view opened from the menu", () => {
    expect(f.second).toHaveLength(1);
    expect(f.droppedUpdate.steps).toEqual([
      { kind: "pick", module: "app/hub.py" },
      { kind: "pick", module: "lib/c.py" },
      { kind: "pick", module: "lib/e.py" },
    ]);
    expect(f.droppedUpdate.commit).toBe(f.commit);
    expect(f.droppedUpdate.tray).toEqual([]);
  });

  it("posts nothing for a view at the scan commit", () => {
    expect(f.currentViewOpened).toBe("current");
    expect(f.currentView).toEqual([]);
  });

  it("gives two rows with different texts for two out-of-date views and none for the current one", () => {
    expect(f.mixed.map((row: { text: string }) => row.text)).toEqual([
      "two is out of date. Since old1234, deleted.py is missing and 2 files became relevant.",
      "one is out of date. Since old1234, deleted.py is missing, 1 relation changed and d.py became relevant.",
    ]);
  });

  it("draws the canvas before the commit comparison arrives and posts after it", () => {
    expect(f.late.count).toBe(2);
    expect(f.late.tray).toBe(0);
    expect(f.lateDone).toHaveLength(1);
    expect(f.lateDone[0].actions).toEqual(["Update"]);
  });
});
