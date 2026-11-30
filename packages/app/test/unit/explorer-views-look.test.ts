import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, here, webkit } from "../../src/look-page";

const HARNESS = `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { loadedOf, mountExplorer } from ${JSON.stringify(here("../test/unit/look-support.ts"))};
import { buildFooter } from ${JSON.stringify(here("footer-view.ts"))};
import { fakeViews } from ${JSON.stringify(here("../test/unit/views-fake.ts"))};
import { fakeWindow } from ${JSON.stringify(here("window-fake.ts"))};
import { parseViewFile } from ${JSON.stringify(here("view-file.ts"))};

window.__fakeWorker = () => {
  const listeners = [];
  return {
    addEventListener: (type, listener) => listeners.push(listener),
    postMessage(request) {
      if (request.cmd !== "layout") return;
      let row = 0;
      const place = (node, depth) => {
        for (const child of node.children || []) {
          child.x = 10 + depth * 20 + (row % 3) * 200;
          child.y = 40 + row * 70;
          row += 1;
          place(child, depth + 1);
        }
      };
      const graph = JSON.parse(JSON.stringify(request.graph));
      place(graph, 0);
      for (const listener of listeners) listener({ data: { id: request.id, data: graph } });
    },
  };
};

const edge = (from, to) => ({ from, to, kind: "depends", line: 1, names: ["X"] });
const ids = ["app/hub.py", "app/a.py", "lib/c.py", "lib/d.py", "lib/e.py"];
const nowScan = {
  commit: "cur1234",
  modules: ids.map((id) => ({ id, kind: "module" })),
  edges: [edge("lib/c.py", "app/a.py"), edge("app/hub.py", "app/a.py"), edge("app/hub.py", "lib/c.py"), edge("app/hub.py", "lib/d.py"), edge("app/hub.py", "lib/e.py")],
  foreign: [],
};
const thenScan = {
  commit: "old1234",
  modules: [...ids, "lib/deleted.py"].map((id) => ({ id, kind: "module" })),
  edges: [edge("lib/c.py", "app/a.py"), edge("app/hub.py", "app/a.py"), edge("app/hub.py", "lib/e.py")],
  foreign: [],
};
const loaded = loadedOf({ modules: ids, scans: [{ file: "scan.json", scan: nowScan }] });

const viewText = (steps, commit, description = "d", extra) => JSON.stringify({ schema_version: extra ? 2 : 1, description, commit, ...(extra || {}), steps }, null, 2) + "\\n";
const pick = (module) => ({ kind: "pick", module });
const tick = () => new Promise((resolve) => setTimeout(resolve, 40));
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const typeInto = (input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };

function mount(files, options, comparisons) {
  const footerEl = document.createElement("footer");
  footerEl.className = "footer";
  document.body.append(footerEl);
  const footer = buildFooter(footerEl);
  const host = document.createElement("div");
  host.style.cssText = "width:1400px;height:800px;display:flex;flex-direction:column";
  document.body.append(host);
  const port = fakeViews(files, options);
  port.scansByCommit.set("old1234", [thenScan]);
  const calls = { scans: [], renames: [] };
  const scansAt = port.scansAt;
  const renamesSince = port.renamesSince;
  port.scansAt = (commit) => { calls.scans.push(commit); return scansAt(commit); };
  port.renamesSince = (commit) => { calls.renames.push(commit); return renamesSince(commit); };
  const win = fakeWindow();
  const state = { count: "" };
  const notes = [];
  const explorer = mountExplorer({ container: host, loaded, title: "demo", onCount: (text) => { state.count = text; }, views: port, post: (input) => { notes.push(input.text); return footer.post(input); }, withdraw: footer.withdraw, reconcileMessages: footer.reconcile, windowPort: win, comparisons });
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const count = () => Number(/^(\\d+) of/.exec(state.count)[1]);
  const lastCurrent = () => win.last();
  const tray = () => [...footerEl.querySelectorAll(".message-list .msg")].map((row) => ({ text: row.querySelector(".msg-text").textContent, actions: [...row.querySelectorAll(".msg-act")].map((n) => n.textContent) }));
  const update = () => click(footerEl.querySelector(".message-list .msg-act"));
  const canvasKids = () => q(".canvas").children.length;
  const badge = () => ({ hidden: footerEl.querySelector(".bell-badge").hidden, count: footerEl.querySelector(".bell-badge").textContent });
  const selected = () => all(".box.selected").map((n) => n.dataset.id);
  return { explorer, footerEl, host, port, win, state, notes, q, all, count, lastCurrent, tray, update, canvasKids, badge, calls, selected };
}

const facts = {};

(async () => {
  await tick();

  const four = mount({ plain: viewText([pick("app/hub.py")], "cur1234") });
  await tick();
  click(four.q(".view-list"));
  click(four.q(".view-item"));
  await tick();
  facts.sameCommit = { tray: four.tray().length, count: four.count() };
  click(four.q('.tree .row[data-path="lib"] .reye'));
  await tick();
  click(four.q(".view-save"));
  await tick();
  const resaved = JSON.parse(four.port.files.get("plain"));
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

  const rv = mount({ v: viewText([pick("app/hub.py")], "cur1234"), w: viewText([pick("app/a.py")], "cur1234") });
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
  click(rv.footerEl.querySelector(".message-list .msg-act"));
  await tick();
  facts.revert.undone = { bar: bar(rv), count: rv.count(), camera: camera(rv) === moved, rowsAfter: revertRows(rv).length };
  click(rv.q(".view-revert"));
  await tick();
  facts.revert.second = { count: rv.count() };
  click(rv.q(".view-list"));
  click(rv.all(".view-item").find((n) => n.textContent.startsWith("w")));
  await tick();
  const wCount = rv.count();
  const guardRow = rv.footerEl.querySelector(".message-list .msg-act");
  if (guardRow) click(guardRow);
  await tick();
  facts.revert.guard = { wCount, after: rv.count(), name: rv.q(".view-name").textContent.trim() };

  const cam = mount({ v: viewText([pick("app/hub.py")], "cur1234") });
  await tick();
  await openFirst(cam);
  const camFitted = camera(cam);
  zoomIn(cam);
  facts.revert.cameraOnly = { bar: bar(cam), moved: camera(cam) !== camFitted };
  click(cam.q(".view-revert"));
  await tick();
  facts.revert.cameraRestored = { fitted: camera(cam) === camFitted, tray: cam.tray().length, bar: bar(cam) };

  const unsaved = mount({});
  await tick();
  click(unsaved.q('.tree .row[data-path="app"] .reye'));
  await tick();
  facts.revert.unsaved = bar(unsaved);
  click(unsaved.q(".view-save"));
  facts.revert.unsavedDialog = !unsaved.q(".view-dialog").hidden;

  const saveIt = mount({ v: viewText([pick("app/hub.py")], "cur1234") });
  await tick();
  await openFirst(saveIt);
  toggleLib(saveIt);
  await tick();
  click(saveIt.q(".view-save"));
  await tick();
  facts.revert.savedClears = { bar: bar(saveIt), steps: JSON.parse(saveIt.port.files.get("v")).steps.length };

  const renamedPick = mount({ r: viewText([pick("app/hub.py"), pick("lib/deleted.py")], "old1234") });
  renamedPick.port.renames = [{ from: "lib/deleted.py", to: "lib/e.py" }];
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
  const lastNote = (ctx) => ctx.notes[ctx.notes.length - 1];
  const modifiedView = async (files, options) => {
    const ctx = mount(files, options);
    await tick();
    await openFirst(ctx);
    toggleLib(ctx);
    await tick();
    return ctx;
  };
  const text0 = viewText([pick("app/hub.py")], "cur1234");
  facts.clr = {};

  const cu = mount({ v: text0 });
  await tick();
  await openFirst(cu);
  const cuNotes = cu.notes.length;
  click(clearBtn(cu));
  await tick();
  facts.clr.unmodified = { ...closed(cu), file: cu.port.files.get("v") === text0, newNotes: cu.notes.length - cuNotes };

  const cm = await modifiedView({ v: text0 });
  const cmCamera = camera(cm);
  const cmCount = cm.count();
  click(clearBtn(cm));
  facts.clr.asked = { prompt: prompt(cm), count: cm.count() === cmCount, file: cm.port.files.get("v") === text0 };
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
  facts.clr.discarded = { ...closed(cm), file: cm.port.files.get("v") === text0, note: lastNote(cm) };
  click(cm.q(".view-back"));
  await tick();
  facts.clr.backAfterDiscard = { name: cm.q(".view-name").textContent.trim(), marker: bar(cm).marker, count: cm.count() === cmCount };

  const cs = await modifiedView({ v: text0 });
  const csNotes = cs.notes.length;
  click(clearBtn(cs));
  choose(cs, "save");
  await tick();
  facts.clr.saved = { ...closed(cs), steps: JSON.parse(cs.port.files.get("v")).steps.length, changed: cs.port.files.get("v") !== text0, notes: cs.notes.slice(csNotes) };
  click(cs.q(".view-back"));
  await tick();
  facts.clr.backAfterSave = { name: cs.q(".view-name").textContent.trim(), marker: bar(cs).marker, count: cs.count() };

  const cf = await modifiedView({ v: text0 }, { writeError: "disk full" });
  const cfCount = cf.count();
  const cfNotes = cf.notes.length;
  click(clearBtn(cf));
  choose(cf, "save");
  await tick();
  facts.clr.failed = { ...closed(cf), name: cf.q(".view-name").textContent.trim(), marker: bar(cf).marker, count: cf.count() === cfCount, notes: cf.notes.slice(cfNotes), file: cf.port.files.get("v") === text0 };

  const cr = await modifiedView({ v: text0, w: viewText([pick("app/a.py")], "cur1234") });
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
  cr.port.edit("v", null);
  await tick();
  facts.clr.dismissOpen = { prompt: prompt(cr).shown, name: cr.q(".view-name").textContent.trim() };

  const cn = mount({});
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


  facts.mg = {};
  const mgA = viewText([pick("app/hub.py")], "cur1234");
  const mgB = viewText([pick("app/a.py")], "cur1234");
  const nameOf = (ctx) => ctx.q(".view-name").textContent.trim();
  const showPanel = async (ctx) => { click(ctx.q(".rail-views")); await tick(); };
  const rowOf = (ctx, n) => ctx.all(".views-row").find((r) => r.dataset.view === n) || null;
  const act = (ctx, n, cls) => click(rowOf(ctx, n).querySelector("." + cls));
  const cardOf = (ctx) => ctx.q(".views-panel .view-details");
  const fill = (ctx, field, value) => typeInto(cardOf(ctx).querySelector(".view-details-" + field), value);
  const problemOf = (ctx) => { const n = cardOf(ctx) && cardOf(ctx).querySelector(".view-details-problem"); return n && !n.hidden ? n.textContent : null; };
  const undoNow = (ctx) => click([...ctx.footerEl.querySelectorAll(".message-list .msg-act")].find((n) => n.textContent === "Undo"));
  const parsedOf = (ctx, n) => { const r = parseViewFile(ctx.port.files.get(n)); return r.ok ? r.view : null; };
  const warned = (ctx) => ctx.notes.some((t) => t.includes("was deleted from"));

  const mr = mount({ a: mgA, b: mgB, bad: "{nope" });
  await tick();
  await showPanel(mr);
  const footOf = (ctx, n) => { const r = rowOf(ctx, n); const foot = r.querySelector(".views-row-foot"); return foot && { classes: [...foot.children].map((c) => c.className), labels: [...foot.querySelectorAll("button")].map((b) => b.textContent), aria: [...foot.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")), buttonsShown: [...foot.querySelectorAll("button")].every((b) => getComputedStyle(b).display !== "none"), tag: r.tagName, role: r.getAttribute("role"), tabindex: r.getAttribute("tabindex") }; };
  facts.mg.rows = { live: footOf(mr, "a"), invalid: { edit: rowOf(mr, "bad").querySelector(".views-edit"), del: rowOf(mr, "bad").querySelector(".views-delete") } };
  click(rowOf(mr, "b").querySelector(".views-row-title"));
  await tick();
  facts.mg.rows.clickTitle = nameOf(mr);
  click(rowOf(mr, "a").querySelector(".views-row-description"));
  await tick();
  facts.mg.rows.clickDescription = nameOf(mr);
  click(rowOf(mr, "b"));
  await tick();
  facts.mg.rows.clickRow = nameOf(mr);
  const mrEnter = mount({ a: mgA, b: mgB });
  await tick();
  await showPanel(mrEnter);
  rowOf(mrEnter, "b").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await tick();
  facts.mg.rows.enter = nameOf(mrEnter);
  const mrEdit = mount({ a: mgA, b: mgB });
  await tick();
  await showPanel(mrEdit);
  act(mrEdit, "b", "views-edit");
  await tick();
  facts.mg.rows.editDoesNotOpen = { name: nameOf(mrEdit), card: cardOf(mrEdit) !== null };
  const mrDel = mount({ a: mgA, b: mgB });
  await tick();
  await showPanel(mrDel);
  act(mrDel, "b", "views-delete");
  await tick();
  facts.mg.rows.deleteDoesNotOpen = nameOf(mrDel);

  const me = mount({ a: mgA, b: mgB });
  await tick();
  await openFirst(me);
  const meCount = me.count();
  await showPanel(me);
  act(me, "b", "views-edit");
  await tick();
  facts.mg.edit = { replaced: rowOf(me, "b") === null && cardOf(me) !== null, fields: ["name", "title", "description"].map((f) => cardOf(me).querySelector(".view-details-" + f).value) };
  fill(me, "name", "!!");
  facts.mg.edit.badName = problemOf(me);
  fill(me, "name", "a");
  facts.mg.edit.duplicate = problemOf(me);
  fill(me, "name", "b");
  fill(me, "title", "Edited title");
  fill(me, "description", "edited description");
  click(cardOf(me).querySelector(".view-details-save"));
  await tick();
  facts.mg.edit.saved = { title: parsedOf(me, "b").title, description: parsedOf(me, "b").description, aSame: me.port.files.get("a") === mgA, open: nameOf(me), count: me.count() === meCount, note: me.notes[me.notes.length - 1], card: cardOf(me) !== null, row: rowOf(me, "b") !== null };
  act(me, "b", "views-edit");
  await tick();
  fill(me, "name", "c");
  click(cardOf(me).querySelector(".view-details-save"));
  await tick();
  facts.mg.edit.renamed = { files: [...me.port.files.keys()].sort(), renamed: me.port.renamed, notes: me.notes.filter((t) => t.startsWith("Renamed")), open: nameOf(me) };

  const mo = await modifiedView({ a: mgA, b: mgB });
  const moCount = mo.count();
  await showPanel(mo);
  act(mo, "a", "views-edit");
  await tick();
  fill(mo, "title", "Open heading");
  fill(mo, "description", "open description");
  click(cardOf(mo).querySelector(".view-details-save"));
  await tick();
  facts.mg.editOpen = { heading: mo.q(".view-heading-title") && mo.q(".view-heading-title").textContent, marker: bar(mo).marker, count: mo.count() === moCount, savedTitle: parsedOf(mo, "a").title, savedSteps: parsedOf(mo, "a").steps.length };

  const mn = mount({ a: mgA, b: mgB });
  await tick();
  await openFirst(mn);
  click(mn.q(".view-list"));
  click(mn.all(".view-item").find((n) => n.textContent.startsWith("b")));
  await tick();
  await showPanel(mn);
  act(mn, "b", "views-edit");
  await tick();
  fill(mn, "name", "z");
  click(cardOf(mn).querySelector(".view-details-save"));
  await tick();
  const mnName = nameOf(mn);
  click(mn.q(".view-back"));
  await tick();
  const mnBack = nameOf(mn);
  click(mn.q(".view-forward"));
  await tick();
  facts.mg.renameOpen = { name: mnName, back: mnBack, forward: nameOf(mn) };

  const mf = mount({ a: mgA, b: mgB }, { writeError: "disk full" });
  await tick();
  await showPanel(mf);
  act(mf, "b", "views-edit");
  await tick();
  fill(mf, "description", "will not save");
  click(cardOf(mf).querySelector(".view-details-save"));
  await tick();
  facts.mg.editFails = { card: cardOf(mf) !== null, problem: problemOf(mf), row: rowOf(mf, "b") !== null, saved: mf.notes.some((t) => t.startsWith("Saved")), file: mf.port.files.get("b") === mgB };

  const ms = mount({ a: mgA, b: mgB });
  await tick();
  await showPanel(ms);
  act(ms, "b", "views-edit");
  await tick();
  const msCard = cardOf(ms);
  fill(ms, "title", "typing");
  toggleLib(ms);
  await tick();
  facts.mg.survives = { same: cardOf(ms) === msCard, value: cardOf(ms).querySelector(".view-details-title").value };
  ms.port.edit("b", null);
  await tick();
  facts.mg.survives.goneWithRow = cardOf(ms) === null;
  act(ms, "a", "views-edit");
  await tick();
  click(ms.q(".views-panel .view-details-cancel"));
  facts.mg.survives.cancelled = cardOf(ms) === null;
  act(ms, "a", "views-edit");
  await tick();
  ms.port.edit("c", mgB);
  await tick();
  facts.mg.survives.otherRowKeeps = cardOf(ms) !== null;
  cardOf(ms).querySelector(".view-details-title").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  facts.mg.survives.escape = cardOf(ms) === null;

  const dn = mount({ a: mgA, b: mgB });
  await tick();
  await openFirst(dn);
  await showPanel(dn);
  act(dn, "b", "views-delete");
  await tick();
  facts.mg.deleteOther = { gone: !dn.port.files.has("b"), dialog: prompt(dn).shown, tray: dn.tray(), open: nameOf(dn), row: rowOf(dn, "b") !== null };
  undoNow(dn);
  await tick();
  facts.mg.deleteOther.undone = { has: dn.port.files.has("b"), row: rowOf(dn, "b") !== null, open: nameOf(dn) };

  const delOpen = async (modify) => {
    const ctx = mount({ a: mgA, b: mgB });
    await tick();
    await openFirst(ctx);
    const saved = ctx.count();
    if (modify) { toggleLib(ctx); await tick(); }
    await showPanel(ctx);
    const filesBefore = [...ctx.port.files.keys()];
    act(ctx, "a", "views-delete");
    await tick();
    return { ctx, saved, filesBefore };
  };
  const closedState = (ctx) => ({ name: nameOf(ctx), count: ctx.count(), save: bar(ctx).save, copy: !ctx.q(".view-copy").disabled, warned: warned(ctx), files: [...ctx.port.files.keys()].sort(), steps: ctx.port.files.get("b") === mgB });
  facts.mg.deleteOpen = {};
  for (const modify of [false, true]) {
    const { ctx, saved } = await delOpen(modify);
    const after = closedState(ctx);
    undoNow(ctx);
    await tick();
    facts.mg.deleteOpen[modify ? "modified" : "plain"] = { after, saved, undone: { name: nameOf(ctx), count: ctx.count(), marker: bar(ctx).marker, has: ctx.port.files.has("a"), same: ctx.port.files.get("a") === mgA } };
  }
  const dm = await delOpen(false);
  click(dm.ctx.q('.tree .row[data-path="app"] .reye'));
  await tick();
  const dmCount = dm.ctx.count();
  undoNow(dm.ctx);
  await tick();
  facts.mg.deleteOpen.busy = { has: dm.ctx.port.files.has("a"), name: nameOf(dm.ctx), count: dm.ctx.count() === dmCount };
  const dh = await delOpen(false);
  const dhBack = await (async () => { click(dh.ctx.q(".view-back")); await tick(); return nameOf(dh.ctx); })();
  facts.mg.deleteOpen.history = dhBack;

  const guardOpen = async (ctx, entry) => {
    if (entry === "panel") { await showPanel(ctx); click(rowOf(ctx, "b").querySelector(".views-row-title")); }
    else if (entry === "menu") { click(ctx.q(".view-list")); click(ctx.all(".view-item").find((n) => n.textContent.startsWith("b"))); }
    else { ctx.port.pending.push("b"); ctx.explorer.openLinkedView(); }
    await tick();
  };
  const guarded = async (entry, choice, options) => {
    const ctx = await modifiedView({ a: mgA, b: mgB }, options);
    const count = ctx.count();
    const notesBefore = ctx.notes.length;
    await guardOpen(ctx, entry);
    const asked = { ...prompt(ctx), name: nameOf(ctx) };
    const written = ctx.port.files.get("a") === mgA;
    if (choice === "escape") {
      ctx.q(".unsaved-dialog").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    } else if (choice === "enter") {
      ctx.q(".unsaved-dialog-save").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    } else {
      choose(ctx, choice);
    }
    await tick();
    return { asked, askedClean: written, after: { shown: prompt(ctx).shown, name: nameOf(ctx), marker: bar(ctx).marker, same: ctx.port.files.get("a") === mgA, steps: JSON.parse(ctx.port.files.get("a")).steps.length, count: ctx.count() === count, notes: ctx.notes.slice(notesBefore) } };
  };
  facts.mg.guard = {};
  for (const entry of ["panel", "menu", "link"]) {
    facts.mg.guard[entry] = { cancel: await guarded(entry, "cancel"), discard: await guarded(entry, "discard"), save: await guarded(entry, "save") };
  }
  facts.mg.guard.escape = await guarded("panel", "escape");
  facts.mg.guard.enter = await guarded("panel", "enter");
  facts.mg.guard.failed = await guarded("menu", "save", { writeError: "disk full" });

  const unguarded = async (setup) => {
    const ctx = await setup();
    return { shown: prompt(ctx).shown, name: nameOf(ctx) };
  };
  facts.mg.noGuard = {
    unmodified: await unguarded(async () => { const c = mount({ a: mgA, b: mgB }); await tick(); await openFirst(c); await guardOpen(c, "menu"); return c; }),
    untitled: await unguarded(async () => { const c = mount({ a: mgA, b: mgB }); await tick(); click(c.q('.tree .row[data-path="app"] .reye')); await tick(); await guardOpen(c, "menu"); return c; }),
    same: await unguarded(async () => { const c = await modifiedView({ a: mgA, b: mgB }); click(c.q(".view-list")); click(c.all(".view-item").find((n) => n.textContent.startsWith("a"))); await tick(); return c; }),
    socket: await unguarded(async () => { const c = await modifiedView({ a: mgA, b: mgB }); await c.win.drive({ action: "open-view", args: ["b"], options: {}, by: "Claude" }); await tick(); return c; }),
    back: await unguarded(async () => { const c = mount({ a: mgA, b: mgB }); await tick(); await openFirst(c); await guardOpen(c, "menu"); toggleLib(c); await tick(); click(c.q(".view-back")); await tick(); return c; }),
  };
  const nb = mount({ a: mgA, b: mgB });
  await tick();
  await openFirst(nb);
  await guardOpen(nb, "menu");
  toggleLib(nb);
  await tick();
  click(nb.q(".view-back"));
  await tick();
  click(nb.q(".view-forward"));
  await tick();
  facts.mg.noGuard.forward = { shown: prompt(nb).shown };

  const trayUpdate = async (choice) => {
    const staleB = viewText([pick("app/hub.py"), pick("lib/c.py"), pick("lib/deleted.py")], "old1234");
    const ctx = mount({ a: mgA, b: staleB });
    await tick();
    click(ctx.q(".view-list"));
    click(ctx.all(".view-item").find((n) => n.textContent.startsWith("b")));
    await tick();
    click(ctx.q(".view-list"));
    click(ctx.all(".view-item").find((n) => n.textContent.startsWith("a")));
    await tick();
    toggleLib(ctx);
    await tick();
    const trayBefore = ctx.tray().length;
    ctx.update();
    await tick();
    const asked = { ...prompt(ctx), name: nameOf(ctx) };
    choose(ctx, choice);
    await tick();
    return { trayBefore, asked, after: { shown: prompt(ctx).shown, name: nameOf(ctx), commit: JSON.parse(ctx.port.files.get("b")).commit, aSame: ctx.port.files.get("a") === mgA, tray: ctx.tray() } };
  };
  facts.mg.trayUpdate = { cancel: await trayUpdate("cancel"), discard: await trayUpdate("discard"), save: await trayUpdate("save") };

  const cc = await modifiedView({ v: text0 });
  click(clearBtn(cc));
  facts.mg.clearBody = prompt(cc);

  const PLAN_PROPOSED = [
    { module: "app/hub.py", kind: "changes" },
    { module: "app/fresh.py", kind: "new" },
    { module: "lib/m.py", kind: "moves", from: "app/a.py" },
    { module: "app/hub.py", member: "Hub.run", kind: "changes" },
    { module: "app/hub.py", member: "Hub.fresh", kind: "new" },
  ];
  const planNotes = [
    { module: "app/hub.py", text: "First", by: "Ken" },
    { module: "app/a.py", text: "Second", by: "Ken" },
    { module: "lib/c.py", text: "Third", by: "Ken" },
  ];
  const planText = (plan) => JSON.stringify({ schema_version: 4, description: "d", commit: "old1234", ...(plan ? { plan: true } : {}), notes: planNotes, ...(plan ? { proposed: PLAN_PROPOSED } : {}), steps: [pick("app/hub.py"), pick("app/a.py"), pick("lib/c.py")] }, null, 2) + "\\n";
  const planFacts = async (plan) => {
    const ctx = mount({ plan: planText(plan) });
    await tick();
    await openFirst(ctx);
    const stages = {};
    const read = (stage) => {
      const text = ctx.port.files.get("plan");
      const parsed = parseViewFile(text);
      const file = JSON.parse(text);
      stages[stage] = { ok: parsed.ok, plan: file.plan, proposed: file.proposed, picks: file.steps.filter((step) => step.kind === "pick").map((step) => step.module), notes: (file.notes || []).map((n) => n.module), title: file.title, commit: file.commit };
    };
    ctx.update();
    await tick();
    read("update");
    toggleLib(ctx);
    await tick();
    click(ctx.q(".view-save"));
    await tick();
    read("save");
    click(ctx.q(".view-name"));
    typeInto(ctx.q(".view-details-title"), "A title");
    await tick();
    click(ctx.q(".view-details-save"));
    await tick();
    read("details");
    const target = plan ? "app/fresh.py" : "lib/e.py";
    click(ctx.q('.box[data-id="' + target + '"] .box-body'));
    await tick();
    key("n");
    await tick();
    typeInto(ctx.q(".note-bubble textarea"), "A fresh note");
    click([...ctx.all(".note-bubble button")].find((b) => b.textContent === "Save"));
    await tick();
    read("note");
    click(ctx.q(".rail-notes"));
    await tick();
    const rows = ctx.all(".note-row");
    const handle = rows[0];
    const lastRow = rows[rows.length - 1].getBoundingClientRect();
    const start = handle.getBoundingClientRect();
    const fire = (type, clientY) => handle.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true, clientX: start.left + 30, clientY }));
    fire("pointerdown", start.top + start.height / 2);
    for (let i = 1; i <= 5; i += 1) { fire("pointermove", start.top + (((lastRow.bottom - 2) - start.top) * i) / 5); await tick(10); }
    fire("pointerup", lastRow.bottom - 2);
    await tick(80);
    read("reorder");
    return stages;
  };
  facts.planSaves = await planFacts(true);
  facts.plainSaves = await planFacts(false);

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

async function collect(): Promise<Facts> {
  return collectFacts<Facts>(HARNESS, "explorer-views", "app");
}

describe.skipIf(webkit === undefined)("saved views in the explorer", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    f = await collect();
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

  it("shows Edit and Delete on a live row's bottom line, Delete only on a stale row and neither on an invalid one", () => {
    const row = f.mg.rows.live;
    expect(row.classes).toEqual([
      "views-row-meta",
      "views-edit",
      "views-delete",
    ]);
    expect(row.labels).toEqual(["Edit", "Delete"]);
    expect(row.aria).toEqual(["Edit a", "Delete a"]);
    expect(row.buttonsShown).toBe(true);
    expect(row).toMatchObject({ tag: "DIV", role: "button", tabindex: "0" });
    expect(f.mg.rows.invalid).toEqual({ edit: null, del: null });
  });

  it("opens a live row on a click anywhere but its buttons and on Enter", () => {
    expect(f.mg.rows.clickTitle).toBe("b");
    expect(f.mg.rows.clickDescription).toBe("a");
    expect(f.mg.rows.clickRow).toBe("b");
    expect(f.mg.rows.enter).toBe("b");
    expect(f.mg.rows.editDoesNotOpen).toEqual({ name: "Untitled", card: true });
    expect(f.mg.rows.deleteDoesNotOpen).toBe("Untitled");
  });

  it("edits a view that is not open in place and saves only its details", () => {
    const e = f.mg.edit;
    expect(e.replaced).toBe(true);
    expect(e.fields).toEqual(["b", "", "d"]);
    expect(e.badName).toBe(
      "Use letters, digits, - and _, starting with a letter or digit (64 at most)",
    );
    expect(e.duplicate).toBe("a already exists");
    expect(e.saved).toMatchObject({
      title: "Edited title",
      description: "edited description",
      aSame: true,
      open: "a",
      count: true,
      note: "Saved b",
      card: false,
      row: true,
    });
    expect(e.renamed.files).toEqual(["a", "c"]);
    expect(e.renamed.renamed).toEqual([{ from: "b", to: "c" }]);
    expect(e.renamed.notes).toEqual(["Renamed b to c"]);
    expect(e.renamed.open).toBe("a");
  });

  it("edits the open view's details without touching a modified canvas", () => {
    expect(f.mg.editOpen.heading).toBe("Open heading");
    expect(f.mg.editOpen.marker).toBe(true);
    expect(f.mg.editOpen.count).toBe(true);
    expect(f.mg.editOpen.savedTitle).toBe("Open heading");
    expect(f.mg.editOpen.savedSteps).toBe(1);
  });

  it("renames the open view from the panel and keeps Back and Forward on it", () => {
    expect(f.mg.renameOpen).toEqual({ name: "z", back: "a", forward: "z" });
  });

  it("keeps the card and shows the error when the edit cannot be written", () => {
    expect(f.mg.editFails.card).toBe(true);
    expect(f.mg.editFails.problem).toContain("disk full");
    expect(f.mg.editFails.row).toBe(false);
    expect(f.mg.editFails.saved).toBe(false);
    expect(f.mg.editFails.file).toBe(true);
  });

  it("keeps the card and what was typed across re-renders, and drops it with its row or on Cancel and Escape", () => {
    expect(f.mg.survives.same).toBe(true);
    expect(f.mg.survives.value).toBe("typing");
    expect(f.mg.survives.goneWithRow).toBe(true);
    expect(f.mg.survives.cancelled).toBe(true);
    expect(f.mg.survives.otherRowKeeps).toBe(true);
    expect(f.mg.survives.escape).toBe(true);
  });

  it("deletes a live view that is not open at once, with Undo and no dialog", () => {
    const d = f.mg.deleteOther;
    expect(d.gone).toBe(true);
    expect(d.dialog).toBe(false);
    expect(d.open).toBe("a");
    expect(d.row).toBe(false);
    expect(d.tray).toEqual([{ text: "Deleted b", actions: ["Undo"] }]);
    expect(d.undone).toEqual({ has: true, row: true, open: "a" });
  });

  it("closes the open view to an empty canvas when it is deleted, and Undo reopens its saved version", () => {
    for (const kind of ["plain", "modified"]) {
      const d = f.mg.deleteOpen[kind];
      expect(d.after).toEqual({
        name: "Untitled",
        count: 0,
        save: false,
        copy: false,
        warned: false,
        files: ["b"],
        steps: true,
      });
      expect(d.undone).toEqual({
        name: "a",
        count: d.saved,
        marker: false,
        has: true,
        same: true,
      });
    }
  });

  it("restores only the file on Undo once something is on the canvas, and records one history step", () => {
    expect(f.mg.deleteOpen.busy).toEqual({
      has: true,
      name: "Untitled",
      count: true,
    });
    expect(f.mg.deleteOpen.history).toBe("Untitled");
  });

  it("asks before opening another view over a modified one from the panel, the drop-down and a link", () => {
    for (const entry of ["panel", "menu", "link"]) {
      const g = f.mg.guard[entry];
      expect(g.cancel.asked).toMatchObject({
        shown: true,
        heading: "Save changes to a?",
        body: "Opening b closes a. Your changes since it was saved will be lost unless you save them.",
        buttons: ["Cancel", "Don't save", "Save"],
        focused: true,
        inCanvas: false,
        inExplorer: true,
        name: "a",
      });
      expect(g.cancel.after).toMatchObject({
        shown: false,
        name: "a",
        marker: true,
        same: true,
        count: true,
      });
      expect(g.discard.after).toMatchObject({
        shown: false,
        name: "b",
        same: true,
      });
      expect(g.save.after).toMatchObject({
        shown: false,
        name: "b",
        same: false,
      });
      expect(g.save.after.steps).toBeGreaterThan(1);
      expect(g.save.after.notes).toContain("Saved a");
    }
  });

  it("asks before the tray's Update opens another view over a modified one and updates it once opened", () => {
    const t = f.mg.trayUpdate;
    for (const choice of ["cancel", "discard", "save"]) {
      expect(t[choice].trayBefore).toBe(1);
      expect(t[choice].asked).toMatchObject({
        shown: true,
        heading: "Save changes to a?",
        body: "Opening b closes a. Your changes since it was saved will be lost unless you save them.",
        name: "a",
      });
      expect(t[choice].after.shown).toBe(false);
    }
    expect(t.cancel.after).toMatchObject({
      name: "a",
      commit: "old1234",
      aSame: true,
    });
    for (const choice of ["discard", "save"]) {
      expect(t[choice].after).toMatchObject({ name: "b", commit: "cur1234" });
      expect(
        t[choice].after.tray.flatMap(
          (row: { actions: string[] }) => row.actions,
        ),
      ).toEqual([]);
    }
    expect(t.discard.after.aSame).toBe(true);
    expect(t.save.after.aSame).toBe(false);
  });

  it("cancels on Escape, saves on Enter and stays put when the guard's Save cannot be written", () => {
    expect(f.mg.guard.escape.after).toMatchObject({
      shown: false,
      name: "a",
      marker: true,
      same: true,
    });
    expect(f.mg.guard.enter.after).toMatchObject({
      shown: false,
      name: "b",
      same: false,
    });
    expect(f.mg.guard.failed.after).toMatchObject({
      shown: false,
      name: "a",
      marker: true,
      same: true,
    });
    expect(f.mg.guard.failed.after.notes.join(" ")).toContain("disk full");
    expect(f.mg.guard.failed.after.notes).not.toContain("Saved a");
  });

  it("opens without a dialog for an unmodified view, an unsaved canvas, the open view, Back, Forward and the socket", () => {
    expect(f.mg.noGuard.unmodified).toEqual({ shown: false, name: "b" });
    expect(f.mg.noGuard.untitled).toEqual({ shown: false, name: "b" });
    expect(f.mg.noGuard.same).toEqual({ shown: false, name: "a" });
    expect(f.mg.noGuard.socket).toEqual({ shown: false, name: "b" });
    expect(f.mg.noGuard.back.shown).toBe(false);
    expect(f.mg.noGuard.forward.shown).toBe(false);
  });

  it("uses the same dialog for Clear with the Clear body", () => {
    expect(f.mg.clearBody).toMatchObject({
      shown: true,
      heading: "Save changes to v?",
      body: "Clearing closes the view. Your changes since it was saved will be lost unless you save them.",
      inExplorer: true,
      inCanvas: false,
    });
  });

  it("keeps a plan and every proposed change through update, Save, a title edit, a note write and a reorder", () => {
    const proposed = [
      { module: "app/hub.py", kind: "changes" },
      { module: "app/fresh.py", kind: "new" },
      { module: "lib/m.py", kind: "moves", from: "app/a.py" },
      { module: "app/hub.py", member: "Hub.run", kind: "changes" },
      { module: "app/hub.py", member: "Hub.fresh", kind: "new" },
    ];

    for (const stage of ["update", "save", "details", "note", "reorder"]) {
      const saved = f.planSaves[stage];

      expect(saved.ok, stage).toBe(true);
      expect(saved.plan, stage).toBe(true);
      expect(saved.proposed, stage).toEqual(proposed);
      expect(saved.picks, stage).not.toContain("app/fresh.py");
      expect(saved.picks, stage).not.toContain("lib/m.py");
    }

    expect(f.planSaves.update.commit).toBe("cur1234");
    expect(f.planSaves.save.picks).toContain("lib/e.py");
    expect(f.planSaves.details.title).toBe("A title");
    expect(f.planSaves.note.notes).toContain("app/fresh.py");
    expect(f.planSaves.reorder.notes).not.toEqual(f.planSaves.note.notes);
  });

  it("writes no plan or proposed key for a plain view through the same sequence", () => {
    for (const stage of ["update", "save", "details", "note", "reorder"]) {
      const saved = f.plainSaves[stage];

      expect(saved.ok, stage).toBe(true);
      expect(saved.plan, stage).toBeUndefined();
      expect(saved.proposed, stage).toBeUndefined();
    }
  });
});
