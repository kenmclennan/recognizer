import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { PRELUDE, scenario } from "../look-views-support";

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
const facts = {};

(async () => {
  const four = await mount({ plain: viewText([pick("app/hub.py")], commit) });
  await tick();
  click(four.q(".view-list"));
  click(four.q(".view-item"));
  await tick();
  facts.sameCommit = { tray: four.tray().length, count: four.count() };
  click(four.q('.tree .row[data-path="lib"] .reye'));
  await tick();
  click(four.q(".view-save"));
  await tick();
  const resaved = JSON.parse(four.world.files.get("plain"));
  facts.resaved = { steps: resaved.steps, description: resaved.description };


  const openFirst = async (ctx) => {
    click(ctx.q(".view-list"));
    click(ctx.q(".view-item"));
    await tick();
  };
  const bar = (ctx) => {
    const mark = ctx.q(".view-modified");
    const revert = ctx.q(".view-revert");
    return { marker: mark !== null && !mark.hidden && getComputedStyle(mark).display !== "none", save: !ctx.q(".view-save").disabled, revertShown: revert !== null && !revert.hidden, revertEnabled: revert !== null && !revert.disabled, label: revert && revert.title, aria: revert && revert.getAttribute("aria-label") };
  };
  const camera = (ctx) => ctx.q(".canvas .world").getAttribute("transform");
  const zoomIn = (ctx) => click(ctx.all(".canvas .control").find((n) => n.textContent === "+"));
  const toggleLib = (ctx) => click(ctx.q('.tree .row[data-path="lib"] .reye'));
  const revertRows = (ctx) => ctx.tray().filter((row) => row.text.startsWith("Reverted"));

  const rv = await mount({ v: viewText([pick("app/hub.py")], commit), w: viewText([pick("app/a.py")], commit) });
  await tick();
  await openFirst(rv);
  const fitted0 = camera(rv);
  facts.revert = { fresh: bar(rv), freshCount: rv.count(), icon: { width: rv.q(".view-revert svg").getBoundingClientRect().width, paths: [...rv.q(".view-revert svg").querySelectorAll("path")].map((n) => n.getAttribute("d")) }, afterSave: rv.q(".view-save").nextElementSibling === rv.q(".view-revert") };
  toggleLib(rv);
  await tick();
  facts.revert.modified = { bar: bar(rv), count: rv.count() };
  toggleLib(rv);
  await tick();
  facts.revert.clearedByHand = { bar: bar(rv), count: rv.count() };
  toggleLib(rv);
  await tick();
  zoomIn(rv);
  const moved = camera(rv);
  facts.revert.beforeRevert = { moved: moved !== fitted0, count: rv.count() };
  click(rv.q(".view-revert"));
  await tick();
  facts.revert.reverted = { bar: bar(rv), count: rv.count(), fitted: camera(rv) === fitted0, rows: revertRows(rv), tray: rv.tray().length };
  click(document.getElementById("footer").querySelector(".message-list .msg-act"));
  await tick();
  facts.revert.undone = { bar: bar(rv), count: rv.count(), camera: camera(rv) === moved, rowsAfter: revertRows(rv).length };
  click(rv.q(".view-revert"));
  await tick();
  facts.revert.second = { count: rv.count() };
  click(rv.q(".view-list"));
  click(rv.all(".view-item").find((n) => n.textContent.startsWith("w")));
  await tick();
  const wCount = rv.count();
  const guardRow = document.getElementById("footer").querySelector(".message-list .msg-act");
  if (guardRow) click(guardRow);
  await tick();
  facts.revert.guard = { wCount, after: rv.count(), name: rv.q(".view-name").textContent.trim() };

  const cam = await mount({ v: viewText([pick("app/hub.py")], commit) });
  await tick();
  await openFirst(cam);
  const camFitted = camera(cam);
  zoomIn(cam);
  facts.revert.cameraOnly = { bar: bar(cam), moved: camera(cam) !== camFitted };
  click(cam.q(".view-revert"));
  await tick();
  facts.revert.cameraRestored = { fitted: camera(cam) === camFitted, tray: cam.tray().length, bar: bar(cam) };

  const unsaved = await mount({});
  await tick();
  click(unsaved.q('.tree .row[data-path="app"] .reye'));
  await tick();
  facts.revert.unsaved = bar(unsaved);
  click(unsaved.q(".view-save"));
  facts.revert.unsavedDialog = !unsaved.q(".view-dialog").hidden;

  const saveIt = await mount({ v: viewText([pick("app/hub.py")], commit) });
  await tick();
  await openFirst(saveIt);
  toggleLib(saveIt);
  await tick();
  click(saveIt.q(".view-save"));
  await tick();
  facts.revert.savedClears = { bar: bar(saveIt), steps: JSON.parse(saveIt.world.files.get("v")).steps.length };

  const renamedPick = await mount({ r: viewText([pick("app/hub.py"), pick("lib/deleted.py")], "old1234") }, { documents: { old1234: [OLD_DOCUMENT] }, renames: [{ from: "lib/deleted.py", to: "lib/e.py" }] });
  await tick();
  await openFirst(renamedPick);
  const renamedOpen = { bar: bar(renamedPick), count: renamedPick.count() };
  click(renamedPick.q(".view-revert"));
  await tick();
  facts.revert.renamedPick = { opened: renamedOpen, reverted: { bar: bar(renamedPick), count: renamedPick.count() } };


  const clearBtn = (ctx) => ctx.all(".canvas .control").find((n) => n.textContent === "Clear");
  const prompt = (ctx) => { const scrim = ctx.q(".unsaved-dialog-scrim"); const node = ctx.q(".unsaved-dialog"); return { shown: scrim !== null && !scrim.hidden, heading: node && node.querySelector(".unsaved-dialog-heading").textContent, body: node && node.querySelector(".unsaved-dialog-body").textContent, buttons: node ? [...node.querySelectorAll("button")].map((b) => b.textContent) : [], focused: node !== null && document.activeElement === node.querySelector(".unsaved-dialog-save"), inCanvas: scrim !== null && ctx.q(".canvas").contains(scrim), inExplorer: scrim !== null && ctx.q(".explorer").contains(scrim) }; };
  const closed = (ctx) => ({ name: ctx.q(".view-name").textContent.trim(), marker: bar(ctx).marker, save: bar(ctx).save, revertShown: bar(ctx).revertShown, copy: !ctx.q(".view-copy").disabled, count: ctx.count(), prompt: prompt(ctx).shown });
  const choose = (ctx, name) => click(ctx.q(".unsaved-dialog-" + name));
  const lastNote = (ctx) => ctx.posted()[ctx.posted().length - 1];
  const modifiedView = async (files, options) => {
    const ctx = await mount(files, options);
    await tick();
    await openFirst(ctx);
    toggleLib(ctx);
    await tick();
    return ctx;
  };
  const text0 = viewText([pick("app/hub.py")], commit);
  facts.clr = {};

  const cu = await mount({ v: text0 });
  await tick();
  await openFirst(cu);
  const cuNotes = cu.posted().length;
  click(clearBtn(cu));
  await tick();
  facts.clr.unmodified = { ...closed(cu), file: cu.world.files.get("v") === text0, newNotes: cu.posted().length - cuNotes };

  const cm = await modifiedView({ v: text0 });
  const cmCamera = camera(cm);
  const cmCount = cm.count();
  click(clearBtn(cm));
  facts.clr.asked = { prompt: prompt(cm), count: cm.count() === cmCount, file: cm.world.files.get("v") === text0 };
  choose(cm, "cancel");
  await tick();
  facts.clr.cancelled = { ...closed(cm), count: cm.count() === cmCount, camera: camera(cm) === cmCamera };
  zoomIn(cm);
  const cmZoomed = camera(cm);
  click(clearBtn(cm));
  zoomIn(cm);
  facts.clr.afterPan = { prompt: prompt(cm).shown, moved: camera(cm) !== cmZoomed };
  choose(cm, "discard");
  await tick();
  facts.clr.discarded = { ...closed(cm), file: cm.world.files.get("v") === text0, note: lastNote(cm) };
  click(cm.q(".view-back"));
  await tick();
  facts.clr.backAfterDiscard = { name: cm.q(".view-name").textContent.trim(), marker: bar(cm).marker, count: cm.count() === cmCount };

  const cs = await modifiedView({ v: text0 });
  click(clearBtn(cs));
  choose(cs, "save");
  await tick();
  facts.clr.saved = { ...closed(cs), steps: JSON.parse(cs.world.files.get("v")).steps.length, changed: cs.world.files.get("v") !== text0, notes: cs.tray().map((row) => row.text) };
  click(cs.q(".view-back"));
  await tick();
  facts.clr.backAfterSave = { name: cs.q(".view-name").textContent.trim(), marker: bar(cs).marker, count: cs.count() };

  const cf = await modifiedView({ v: text0 }, { writeError: "disk full" });
  const cfCount = cf.count();
  const cfNotes = cf.posted().length;
  click(clearBtn(cf));
  choose(cf, "save");
  await tick();
  facts.clr.failed = { ...closed(cf), name: cf.q(".view-name").textContent.trim(), marker: bar(cf).marker, count: cf.count() === cfCount, notes: cf.posted().slice(cfNotes), file: cf.world.files.get("v") === text0 };

  const cr = await modifiedView({ v: text0, w: viewText([pick("app/a.py")], commit) });
  click(clearBtn(cr));
  click(cr.q(".view-revert"));
  await tick();
  facts.clr.dismissRevert = { prompt: prompt(cr).shown, name: cr.q(".view-name").textContent.trim() };
  toggleLib(cr);
  await tick();
  click(clearBtn(cr));
  toggleLib(cr);
  await tick();
  facts.clr.dismissByHand = prompt(cr).shown;
  toggleLib(cr);
  await tick();
  click(clearBtn(cr));
  cr.world.edit("v", null);
  await tick();
  facts.clr.dismissOpen = { prompt: prompt(cr).shown, name: cr.q(".view-name").textContent.trim() };

  const cn = await mount({});
  await tick();
  click(cn.q('.tree .row[data-path="app"] .reye'));
  await tick();
  const cnBefore = { count: cn.count(), save: bar(cn).save };
  click(clearBtn(cn));
  await tick();
  facts.clr.noView = { before: cnBefore, after: closed(cn) };

  const cp = await modifiedView({ v: text0 });
  click(clearBtn(cp));
  facts.clr.escape = (() => { cp.q(".unsaved-dialog").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); return prompt(cp).shown; })();

  live.dispose();
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("saved views in the explorer", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "explorer-views-root-3");
  }, scaledTimeout(180000));

  it("shows no warning for a view at the current commit and records only picks on save", () => {
    expect(f.sameCommit.tray).toBe(0);
    expect(f.sameCommit.count).toBe(1);
    expect(f.resaved.description).toBe("d");
    expect(f.resaved.steps).toEqual([
      { kind: "pick", module: "app/hub.py" },
      { kind: "pick", module: "lib/c.py" },
      { kind: "pick", module: "lib/d.py" },
      { kind: "pick", module: "lib/e.py" },
    ]);
  });
  it("shows a muted modified marker and enables Save only while the canvas differs from the saved file", () => {
    expect(f.revert.fresh).toMatchObject({ marker: false, save: false });
    expect(f.revert.modified.bar).toMatchObject({ marker: true, save: true });
    expect(f.revert.clearedByHand.bar).toMatchObject({
      marker: false,
      save: false,
    });
    expect(f.revert.clearedByHand.count).toBe(f.revert.freshCount);
  });

  it("puts a 16px rotate-ccw Revert beside Save, disabled when nothing differs", () => {
    expect(f.revert.afterSave).toBe(true);
    expect(f.revert.icon.width).toBe(16);
    expect(f.revert.icon.paths).toEqual([
      "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",
      "M3 3v5h5",
    ]);
    expect(f.revert.fresh).toMatchObject({
      revertShown: true,
      revertEnabled: false,
    });
  });

  it("reverts a modified view to its saved files and fitted framing and offers Undo", () => {
    expect(f.revert.modified.bar).toMatchObject({
      revertEnabled: true,
      label: "Revert to saved",
      aria: "Revert to saved",
    });
    expect(f.revert.beforeRevert.moved).toBe(true);
    expect(f.revert.reverted.count).toBe(1);
    expect(f.revert.reverted.fitted).toBe(true);
    expect(f.revert.reverted.bar).toMatchObject({
      marker: false,
      save: false,
      revertEnabled: false,
    });
    expect(f.revert.reverted.rows).toEqual([
      { text: "Reverted v to its saved version.", actions: ["Undo"] },
    ]);
  });

  it("undoes a revert to the files and camera from just before it", () => {
    expect(f.revert.undone.count).toBe(f.revert.beforeRevert.count);
    expect(f.revert.undone.camera).toBe(true);
    expect(f.revert.undone.bar.marker).toBe(true);
  });

  it("does nothing on Undo once another view is open", () => {
    expect(f.revert.guard.name).toBe("w");
    expect(f.revert.guard.after).toBe(f.revert.guard.wCount);
  });

  it("restores only the camera, without a message, when the view was only panned or zoomed", () => {
    expect(f.revert.cameraOnly.moved).toBe(true);
    expect(f.revert.cameraOnly.bar).toMatchObject({
      marker: false,
      save: false,
      revertEnabled: true,
      label: "Back to the saved position",
    });
    expect(f.revert.cameraRestored.fitted).toBe(true);
    expect(f.revert.cameraRestored.tray).toBe(0);
    expect(f.revert.cameraRestored.bar.revertEnabled).toBe(false);
  });

  it("gives an unsaved view no Revert and a Save that opens the naming dialog", () => {
    expect(f.revert.unsaved).toMatchObject({
      revertShown: false,
      marker: false,
      save: true,
    });
    expect(f.revert.unsavedDialog).toBe(true);
  });

  it("clears the marker when a modified view is saved", () => {
    expect(f.revert.savedClears.bar).toMatchObject({
      marker: false,
      save: false,
    });
    expect(f.revert.savedClears.steps).toBe(4);
  });

  it("reads a view with a renamed pick as modified on opening and clears it on Revert", () => {
    expect(f.revert.renamedPick.opened.bar.marker).toBe(true);
    expect(f.revert.renamedPick.opened.count).toBe(2);
    expect(f.revert.renamedPick.reverted.bar.marker).toBe(false);
    expect(f.revert.renamedPick.reverted.count).toBe(1);
  });

  it("closes an unmodified loaded view at once on Clear, writing nothing", () => {
    expect(f.clr.unmodified).toMatchObject({
      name: "Untitled",
      marker: false,
      save: false,
      revertShown: false,
      copy: false,
      count: 0,
      prompt: false,
      file: true,
      newNotes: 0,
    });
  });

  it("asks before clearing a modified view and leaves everything on Cancel", () => {
    expect(f.clr.asked.prompt).toMatchObject({
      shown: true,
      heading: "Save changes to v?",
      buttons: ["Cancel", "Don't save", "Save"],
      focused: true,
      body: "Clearing closes the view. Your changes since it was saved will be lost unless you save them.",
      inCanvas: false,
      inExplorer: true,
    });
    expect(f.clr.asked.count).toBe(true);
    expect(f.clr.asked.file).toBe(true);
    expect(f.clr.cancelled).toMatchObject({
      name: "v",
      marker: true,
      save: true,
      prompt: false,
      count: true,
      camera: true,
    });
  });

  it("keeps the prompt open across a pan or zoom", () => {
    expect(f.clr.afterPan).toEqual({ prompt: true, moved: true });
  });

  it("closes without writing on Don't save and Back returns the unsaved canvas", () => {
    expect(f.clr.discarded).toMatchObject({
      name: "Untitled",
      count: 0,
      prompt: false,
      file: true,
      note: "Closed v. The saved view is unchanged.",
    });
    expect(f.clr.backAfterDiscard).toEqual({
      name: "v",
      marker: true,
      count: true,
    });
  });

  it("writes then closes on Save with one toast, and Back returns the view", () => {
    expect(f.clr.saved).toMatchObject({
      name: "Untitled",
      count: 0,
      changed: true,
      notes: ["Saved v and closed it."],
    });
    expect(f.clr.saved.steps).toBeGreaterThan(1);
    expect(f.clr.backAfterSave).toMatchObject({ name: "v", marker: false });
    expect(f.clr.backAfterSave.count).toBeGreaterThan(0);
  });

  it("keeps the view open and modified when the prompt's Save fails", () => {
    expect(f.clr.failed).toMatchObject({
      name: "v",
      marker: true,
      prompt: false,
      count: true,
      file: true,
    });
    expect(f.clr.failed.notes.join(" ")).toContain("disk full");
    expect(f.clr.failed.notes.join(" ")).not.toContain("closed it");
  });

  it("dismisses the prompt when the view is reverted, undone by hand or another is opened", () => {
    expect(f.clr.dismissRevert).toEqual({ prompt: false, name: "v" });
    expect(f.clr.dismissByHand).toBe(false);
    expect(f.clr.dismissOpen).toEqual({ prompt: false, name: "Untitled" });
  });

  it("empties the canvas with no prompt when no view is loaded, then disables Save", () => {
    expect(f.clr.noView.before.save).toBe(true);
    expect(f.clr.noView.after).toMatchObject({
      name: "Untitled",
      count: 0,
      save: false,
      prompt: false,
    });
  });

  it("chooses cancel on Escape", () => {
    expect(f.clr.escape).toBe(false);
  });
});
