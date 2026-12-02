import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { PRELUDE, scenario } from "../look-views-support";

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
const facts = {};
const viewAt = (...modules) => viewText(modules.map(pick), commit);

(async () => {
  const rename = await mount({ alpha: viewAt("app/hub.py"), beta: viewAt("app/a.py") });
  click(rename.q(".view-list"));
  click(rename.all(".view-item")[0]);
  await tick();
  const card = () => rename.q(".view-details");
  const field = (kind) => rename.q(".view-details-" + kind);
  const press = (node, k, extra) => node.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));
  const headingNow = () => ({ title: rename.all(".view-heading-title tspan").map((t) => t.textContent).join(" "), description: rename.all(".view-heading-description tspan").map((t) => t.textContent).join(" ") });
  const cardShown = () => !card().hidden;
  const file = (n) => JSON.parse(rename.world.files.get(n));
  click(rename.q(".view-name"));
  facts.editing = { card: cardShown(), name: field("name").value, title: field("title").value, description: field("description").value, saveDisabled: field("save").disabled, nameVisible: !rename.q(".view-name").hidden, inlineFields: rename.all(".view-name-field-inline, .view-title-field-inline").length, descriptionTag: field("description").tagName, focused: document.activeElement === field("title") };
  facts.headingBefore = headingNow();
  typeInto(field("title"), "Draft title");
  typeInto(field("description"), "Draft description");
  await tick();
  facts.preview = { heading: headingNow(), saveDisabled: field("save").disabled };
  press(field("title"), "Escape");
  await tick();
  facts.escaped = { card: cardShown(), heading: headingNow(), name: rename.q(".view-name").textContent, renamed: rename.world.renamed.length };
  click(rename.q(".view-name"));
  typeInto(field("title"), "Draft again");
  await tick();
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  await tick();
  facts.outside = { card: cardShown(), heading: headingNow() };
  click(rename.q(".view-name"));
  typeInto(field("title"), "Draft cancel");
  await tick();
  click(field("cancel"));
  await tick();
  facts.cancelled = { card: cardShown(), heading: headingNow(), written: rename.world.files.get("alpha") };
  click(rename.q(".view-name"));
  typeInto(field("name"), "beta");
  facts.taken = { problem: field("problem").hidden ? "" : field("problem").textContent, invalid: field("name").getAttribute("aria-invalid"), saveDisabled: field("save").disabled, renamed: rename.world.renamed.length, files: [...rename.world.files.keys()] };
  typeInto(field("name"), "");
  facts.emptyName = { problem: field("problem").textContent, saveDisabled: field("save").disabled };
  typeInto(field("name"), "bad name!");
  facts.badName = { problem: field("problem").textContent, saveDisabled: field("save").disabled, renamed: rename.world.renamed.length };
  typeInto(field("name"), "alpha");
  typeInto(field("title"), "Own name");
  facts.ownName = { problem: field("problem").hidden ? "" : field("problem").textContent, saveDisabled: field("save").disabled };
  typeInto(field("description"), "   ");
  facts.blankDescription = { saveDisabled: field("save").disabled };
  typeInto(field("description"), "d");
  field("title").dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
  await tick();
  facts.blurred = { card: cardShown(), renamed: rename.world.renamed.length, title: file("alpha").title ?? null };
  press(field("title"), "Escape");
  await tick();
  click(rename.q(".view-name"));
  typeInto(field("name"), "gamma");
  typeInto(field("title"), "T3");
  typeInto(field("description"), "D3");
  press(field("description"), "Enter");
  facts.plainEnter = { card: cardShown(), renamed: rename.world.renamed.length };
  const before2 = rename.published().length;
  press(field("description"), "Enter", { metaKey: true });
  await tick(2);
  click(rename.q(".view-list"));
  facts.renamed = { card: cardShown(), name: rename.q(".view-name").textContent, port: rename.world.renamed, files: [...rename.world.files.keys()], saved: file("gamma"), menu: rename.all(".view-item").map((n) => n.querySelector(".view-item-name").textContent), current: rename.all(".view-item.current").map((n) => n.querySelector(".view-item-name").textContent), currentView: rename.last().view, wrote: rename.published().length > before2, notice: rename.posted().join(" | "), heading: headingNow() };
  click(rename.q(".view-list"));
  click(rename.q(".view-name"));
  typeInto(field("title"), "T4");
  press(field("title"), "Enter");
  await tick(2);
  facts.enterTitle = { card: cardShown(), title: file("gamma").title };
  click(rename.q(".view-name"));
  typeInto(field("description"), "D5");
  press(field("name"), "Enter");
  await tick(2);
  facts.enterName = { card: cardShown(), description: file("gamma").description, renamed: rename.world.renamed.length };
  click(rename.q(".view-name"));
  typeInto(field("title"), "   ");
  press(field("title"), "Enter");
  await tick(2);
  facts.clearedTitle = { hasTitle: "title" in file("gamma") };
  const currentItem = rename.q(".view-item.current");
  const itemProbe = (css) => { const n = document.createElement("i"); n.style.color = css; n.style.backgroundColor = css; document.body.append(n); const c = [getComputedStyle(n).color, getComputedStyle(n).backgroundColor]; n.remove(); return c; };
  facts.currentItem = { before: getComputedStyle(currentItem.querySelector(".view-item-name"), "::before").content, background: getComputedStyle(currentItem).backgroundColor, name: getComputedStyle(currentItem.querySelector(".view-item-name")).color, selection: itemProbe("var(--sel)")[0], selectionBackground: itemProbe("var(--selbg)")[1] };
  click(rename.q(".view-back"));
  click(rename.q(".view-forward"));
  await tick();
  facts.afterRenameBack = rename.last().view;

  const nowhere = await mount({ gone: viewText([pick("app/hub.py"), pick("lib/c.py"), pick("lib/deleted.py")], "old1234") });
  click(nowhere.q(".view-list"));
  click(nowhere.q(".view-item"));
  await tick();
  facts.unavailable = nowhere.tray();

  const refused = await mount({ refused: viewText([pick("app/hub.py")], "old1234") }, {}, { hold: (command, args) => command === "core_call" && args.op === "view.staleness" ? Promise.reject(new Error("refused")) : undefined });
  click(refused.q(".view-list"));
  click(refused.q(".view-item"));
  await tick();
  facts.refused = refused.tray();

  const five = await mount({ listed: viewAt("app/hub.py") });
  const fiveName = five.q(".view-list");
  const menuOf = () => five.q(".view-menu");
  const labels = {};
  for (const [selector, label] of [[".view-list", "Saved views"], [".view-back", "Back"], [".view-forward", "Forward"], [".view-save", "Save the view"], [".view-copy", "Copy the view's link"]]) {
    const node = five.q(selector);
    const svg = node.querySelector("svg");
    labels[selector] = { aria: node.getAttribute("aria-label") === label, title: node.title === label, text: node.textContent.trim(), width: svg && svg.getBoundingClientRect().width, stroke: svg && getComputedStyle(svg).strokeWidth };
  }
  const chevron = fiveName.querySelector("svg.view-chevron");
  facts.barLook = { labels, nameText: five.q(".view-name").textContent.trim(), nameChevron: five.q(".view-name svg") !== null, weight: getComputedStyle(five.q(".view-name")).fontWeight, chevron: chevron && chevron.getBoundingClientRect().width };
  click(fiveName);
  facts.listedMenu = { hidden: menuOf().hidden, items: five.all(".view-item").map((n) => n.textContent), expanded: fiveName.getAttribute("aria-expanded") };
  key("Escape");
  facts.afterEscape = { hidden: menuOf().hidden, expanded: fiveName.getAttribute("aria-expanded") };
  click(fiveName);
  five.host.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  facts.afterOutside = menuOf().hidden;
  click(fiveName);
  fiveName.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  facts.afterInside = menuOf().hidden;
  click(five.q(".view-item"));
  facts.afterChoose = menuOf().hidden;
  await tick();

  const six = await mount({ ok: viewAt("app/hub.py") }, { listError: "no folder" });
  click(six.q(".view-list"));
  facts.failedList = { menu: six.q(".view-menu").textContent, notice: six.posted().join(" | "), noticeShown: six.posted().length > 0 };

  const broken = await mount({}, { writeError: "disk full" });
  click(broken.q('.tree .row[data-path="app"] .reye'));
  await tick();
  click(broken.q(".view-save"));
  typeInto(broken.q(".view-dialog .view-field-name"), "keep");
  typeInto(broken.q(".view-dialog .view-field-description"), "a long description kept after a failure");
  click(broken.q(".view-confirm"));
  await tick();
  const descriptionBox = broken.q(".view-dialog .view-field-description");
  facts.failedSave = {
    dialogOpen: !broken.q(".view-dialog").hidden,
    name: broken.q(".view-dialog .view-field-name").value,
    description: descriptionBox.value,
    problem: broken.q(".view-problem").textContent,
    notice: broken.posted().join(" | "),
    tag: descriptionBox.tagName,
    rows: descriptionBox.rows,
    wrapsInside: descriptionBox.offsetWidth <= broken.q(".view-dialog").offsetWidth,
    enterPrevented: !descriptionBox.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })),
    enabled: !broken.q(".view-confirm").disabled,
  };

  const seven = await mount({ ok: viewAt("app/hub.py") }, { refused: ["views/x.json: unreadable"] });
  facts.refusedList = { notice: seven.posted().join(" | "), items: (click(seven.q(".view-list")), seven.all(".view-item").length) };

  const untitled = await mount({ taken: viewAt("app/hub.py") });
  click(untitled.q('.tree .row[data-path="app"] .reye'));
  await tick();
  click(untitled.q(".view-name"));
  const uf = (kind) => untitled.q(".view-details-" + kind);
  facts.untitledField = uf("name").value;
  facts.untitledFocus = document.activeElement === uf("name");
  typeInto(uf("name"), "taken");
  typeInto(uf("description"), "shows fresh");
  facts.untitledTaken = { problem: uf("problem").textContent, saveDisabled: uf("save").disabled, dialog: !untitled.q(".view-dialog").hidden };
  typeInto(uf("name"), "fresh");
  facts.untitledNamed = { saveDisabled: uf("save").disabled, dialog: !untitled.q(".view-dialog").hidden, written: [...untitled.world.files.keys()] };
  click(uf("save"));
  await tick(2);
  facts.untitledSaved = { files: [...untitled.world.files.keys()], name: untitled.q(".view-name").textContent, card: !untitled.q(".view-details").hidden, file: JSON.parse(untitled.world.files.get("fresh")) };

  live.dispose();
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("saved views in the explorer", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "explorer-views-root-2");
  }, scaledTimeout(180000));

  it("says the view could not be compared, with no action, when the commit cannot be scanned", () => {
    expect(f.unavailable).toEqual([
      {
        text: "Could not compare gone with old1234. That commit could not be scanned.",
        actions: [],
      },
    ]);
  });

  it("says the view could not be compared, with no action, when the comparison is refused", () => {
    expect(f.refused).toHaveLength(1);
    expect(f.refused).toEqual([
      {
        text: "Could not compare refused with old1234. That commit could not be scanned.",
        actions: [],
      },
    ]);
  });

  it("draws the bar with 16px stroke icons labelled and titled, and a chevron after the name", () => {
    for (const [selector, entry] of Object.entries(f.barLook.labels) as [
      string,
      {
        aria: boolean;
        title: boolean;
        text: string;
        width: number;
        stroke: string;
      },
    ][]) {
      expect(entry.aria, selector).toBe(true);
      expect(entry.title, selector).toBe(true);
      expect(entry.text, selector).toBe("");
      expect(entry.width, selector).toBe(16);
      expect(entry.stroke, selector).toBe("2px");
    }

    expect(f.barLook.nameText).toBe("Untitled");
    expect(Number(f.barLook.weight)).toBeGreaterThanOrEqual(600);
    expect(f.barLook.chevron).toBe(12);
  });

  it("puts the saved-views list on its own folder-open button with a chevron before the name", () => {
    expect(f.barLook.labels[".view-list"].aria).toBe(true);
    expect(f.barLook.labels[".view-list"].title).toBe(true);
    expect(f.barLook.nameChevron).toBe(false);
  });

  it("opens one card with the three fields filled from the open view and Save disabled", () => {
    expect(f.editing).toEqual({
      card: true,
      name: "alpha",
      title: "",
      description: "d",
      saveDisabled: true,
      nameVisible: true,
      inlineFields: 0,
      descriptionTag: "TEXTAREA",
      focused: true,
    });
  });

  it("shows the draft title and description in the heading while typing", () => {
    expect(f.headingBefore.title).toBe("");
    expect(f.preview.heading).toEqual({
      title: "Draft title",
      description: "Draft description",
    });
    expect(f.preview.saveDisabled).toBe(false);
  });

  it("restores the heading on Escape, on a click outside and on Cancel", () => {
    expect(f.escaped).toEqual({
      card: false,
      heading: f.headingBefore,
      name: "alpha",
      renamed: 0,
    });
    expect(f.outside).toEqual({ card: false, heading: f.headingBefore });
    expect(f.cancelled.card).toBe(false);
    expect(f.cancelled.heading).toEqual(f.headingBefore);
    expect(JSON.parse(f.cancelled.written).title).toBeUndefined();
  });

  it("refuses a taken, empty or malformed name under the field and disables Save", () => {
    expect(f.taken.problem).toBe("beta already exists");
    expect(f.taken.invalid).toBe("true");
    expect(f.taken.saveDisabled).toBe(true);
    expect(f.taken.renamed).toBe(0);
    expect(f.taken.files).toEqual(["alpha", "beta"]);
    expect(f.emptyName).toEqual({
      problem: "A view needs a name",
      saveDisabled: true,
    });
    expect(f.badName.problem).toContain("Use letters");
    expect(f.badName.saveDisabled).toBe(true);
    expect(f.badName.renamed).toBe(0);
  });

  it("does not call the view's own name a clash and disables Save for a blank description", () => {
    expect(f.ownName).toEqual({ problem: "", saveDisabled: false });
    expect(f.blankDescription.saveDisabled).toBe(true);
  });

  it("does not commit on blur", () => {
    expect(f.blurred).toEqual({ card: true, renamed: 0, title: null });
  });

  it("saves the name, title and description in one action on Cmd+Enter in the description", () => {
    expect(f.plainEnter).toEqual({ card: true, renamed: 0 });
    expect(f.renamed.card).toBe(false);
    expect(f.renamed.name).toBe("gamma");
    expect(f.renamed.port).toEqual([{ from: "alpha", to: "gamma" }]);
    expect(f.renamed.saved.title).toBe("T3");
    expect(f.renamed.saved.description).toBe("D3");
    expect(f.renamed.notice).toContain("Renamed alpha to gamma");
    expect(f.renamed.notice).toContain("Saved gamma");
    expect(f.renamed.heading).toEqual({ title: "T3", description: "D3" });
  });

  it("saves on Enter in Title and in Name, and a blank title removes the title", () => {
    expect(f.enterTitle).toEqual({ card: false, title: "T4" });
    expect(f.enterName).toEqual({
      card: false,
      description: "D5",
      renamed: 1,
    });
    expect(f.clearedTitle.hasTitle).toBe(false);
  });

  it("marks the open dropdown item by selection colours with no glyph", () => {
    expect(
      f.currentItem.before === "none" || f.currentItem.before === "normal",
    ).toBe(true);
    expect(f.currentItem.name).toBe(f.currentItem.selection);
    expect(f.currentItem.background).toBe(f.currentItem.selectionBackground);
  });

  it("follows the rename everywhere", () => {
    expect(f.renamed.files).toEqual(["beta", "gamma"]);
    expect(f.renamed.menu).toEqual(["beta", "gamma"]);
    expect(f.renamed.current).toEqual(["gamma"]);
    expect(f.renamed.currentView).toBe("gamma");
    expect(f.renamed.wrote).toBe(true);
    expect(f.renamed.notice).not.toContain("deleted");
    expect(f.afterRenameBack).toBe("gamma");
  });

  it("opens the card with Name empty for an Untitled view and saves through saveNew", () => {
    expect(f.untitledField).toBe("");
    expect(f.untitledFocus).toBe(true);
    expect(f.untitledTaken.problem).toContain("taken already exists");
    expect(f.untitledTaken.saveDisabled).toBe(true);
    expect(f.untitledTaken.dialog).toBe(false);
    expect(f.untitledNamed).toEqual({
      saveDisabled: false,
      dialog: false,
      written: ["taken"],
    });
    expect([...f.untitledSaved.files].sort()).toEqual(["fresh", "taken"]);
    expect(f.untitledSaved.name).toBe("fresh");
    expect(f.untitledSaved.card).toBe(false);
    expect(f.untitledSaved.file.description).toBe("shows fresh");
  });

  it("lists the saved views the port holds at startup in the menu", () => {
    expect(f.listedMenu.hidden).toBe(false);
    expect(f.listedMenu.expanded).toBe("true");
    expect(f.listedMenu.items).toHaveLength(1);
    expect(f.listedMenu.items[0]).toContain("listed");
  });

  it("closes the menu on Escape, on a click outside it and on choosing a view, and not on a click inside the bar", () => {
    expect(f.afterEscape.hidden).toBe(true);
    expect(f.afterEscape.expanded).toBe("false");
    expect(f.afterOutside).toBe(true);
    expect(f.afterInside).toBe(false);
    expect(f.afterChoose).toBe(true);
  });

  it("keeps the dialog open with its values and says why when a save fails, in a wrapping three-line description", () => {
    expect(f.failedSave.dialogOpen).toBe(true);
    expect(f.failedSave.name).toBe("keep");
    expect(f.failedSave.description).toBe(
      "a long description kept after a failure",
    );
    expect(f.failedSave.problem).toContain("disk full");
    expect(f.failedSave.notice).toContain("Could not save keep");
    expect(f.failedSave.tag).toBe("TEXTAREA");
    expect(f.failedSave.rows).toBe(3);
    expect(f.failedSave.wrapsInside).toBe(true);
    expect(f.failedSave.enabled).toBe(true);
  });

  it("posts a failed list as a message and never says there are no saved views", () => {
    expect(f.failedList.noticeShown).toBe(true);
    expect(f.failedList.notice).toContain("Could not list saved views");
    expect(f.failedList.notice).toContain("no folder");
    expect(f.failedList.menu).toContain(
      "could not be listed: Error: no folder",
    );
    expect(f.failedList.menu).not.toContain("No saved views");
  });

  it("posts a view file the list refused as a message and still lists the rest", () => {
    expect(f.refusedList.notice).toContain("views/x.json: unreadable");
    expect(f.refusedList.items).toBe(1);
  });
});
