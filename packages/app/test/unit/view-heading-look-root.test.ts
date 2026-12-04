import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const IDS = ["app/hub.py", "app/a.py", "lib/c.py", "lib/d.py", "lib/e.py"];
const TEXT = "def f():\n    return 1\n";
const edge = (from: string, to: string) => ({
  from,
  to,
  kind: "depends",
  line: 1,
  names: ["X"],
});

const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
  edges: [
    edge("lib/c.py", "app/a.py"),
    edge("app/hub.py", "app/a.py"),
    edge("app/hub.py", "lib/c.py"),
    edge("app/hub.py", "lib/d.py"),
    edge("app/hub.py", "lib/e.py"),
  ],
  foreign: [],
};

const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: { "recognizer-scan-typescript": scanProgram(SCAN) },
});

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { headingMetrics } from ${JSON.stringify(here("view-heading.ts"))};
${FAKE_WORKER}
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
        if (depth === 0 && window.__frameWidth) {
          for (const child of node.children || []) child.width = window.__frameWidth;
        }
      };
      const graph = JSON.parse(JSON.stringify(request.graph));
      place(graph, 0);
      for (const listener of listeners) listener({ data: { id: request.id, data: graph } });
    },
  };
};
const recording = ${JSON.stringify(recording)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const commit = recording.loaded.scans[0].document.commit;
const fire = (event, payload = null) => { const bridge = window.__lookBridge; for (const id of bridge.listening.get(event) || []) bridge.callbacks.get(id)({ event, id, payload }); };
const viewJson = (steps, extra) => JSON.stringify({ schema_version: 4, ...extra, commit, steps }, null, 2) + "\\n";
const pick = (module) => ({ kind: "pick", module });
const click = (node, what = "node") => { if (!node) throw new Error("missing " + what); node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const typeInto = (input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };
const press = (input, k) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const REPEATED = Array.from({ length: 200 }, () => "word").join(" ");
const appOnly = [pick("app/hub.py"), pick("app/a.py")];
const both = [pick("app/hub.py"), pick("lib/c.py")];
const host = document.getElementById("content");
let live = null;

async function mount(files) {
  live?.dispose();
  host.replaceChildren();
  const store = new Map(Object.entries(files));
  const listing = () => [...store].map(([name, text]) => ({ name, text }));
  const pages = pageAnswers(recording, { views: listing() });
  const answer = (command, args) => {
    if (command === "core_call" && args.op === "view.list") return { ok: { views: listing(), refused: [] } };
    if (command === "core_call" && args.op === "view.save") { const saved = pages(command, args); store.set(args.args.name, saved.ok.text); fire("views-changed"); return saved; }
    if (command === "core_call" && args.op === "view.rename") { store.set(args.args.to, store.get(args.args.from)); store.delete(args.args.from); fire("views-changed"); return { ok: null }; }
    return pages(command, args);
  };
  live = await drawRecording(host, recording, { answer });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const edit = (name, text) => { store.set(name, text); fire("views-changed"); };
  return { host, store, edit, q, all };
}

async function open(page, name) {
  click(page.q(".view-list"), "view list");
  const item = page.all(".view-item").find((n) => n.querySelector(".view-item-name").textContent === name);
  if (!item) throw new Error("no item " + name + " in " + page.all(".view-item").map((n) => n.textContent).join("|"));
  click(item, "view item");
  await tick();
}
const frameRects = (page) => page.all(".frame").map((f) => { const r = f.querySelector("rect"); return { x: Number(r.getAttribute("x")), y: Number(r.getAttribute("y")), width: Number(r.getAttribute("width")) }; });
const headingOf = (page) => {
  const g = page.q(".view-heading");
  if (g === null) return null;
  const n = (name) => Number(g.dataset[name]);
  return { x: n("x"), y: n("y"), width: n("width"), height: n("height"), centre: n("x") + n("width") / 2, bottom: n("y") + n("height"), title: [...g.querySelectorAll(".view-heading-title tspan")].map((t) => t.textContent), description: [...g.querySelectorAll(".view-heading-description tspan")].map((t) => t.textContent), insideWorld: g.closest(".world") !== null, pointerEvents: g.style.pointerEvents };
};
const midpoint = (rects) => (Math.min(...rects.map((r) => r.x)) + Math.max(...rects.map((r) => r.x + r.width))) / 2;
const top = (rects) => Math.min(...rects.map((r) => r.y));
const facts = { commit };

(async () => {
  const page = await mount({
    one: viewJson(appOnly, { title: "One folder", description: "Shows the app." }),
    two: viewJson(both, { title: "Two folders", description: "Shows both." }),
    untitled: viewJson(appOnly, { description: "Only a description." }),
    wide: viewJson([pick("lib/d.py"), pick("lib/e.py")], { title: "Wide", description: "Shows the app." }),
    long: viewJson(appOnly, { title: "Long", description: REPEATED }),
  });

  facts.emptyCanvas = page.q(".view-heading") === null;

  await open(page, "one");
  const oneFrames = frameRects(page);
  const drawnSizes = (width) => { const m = headingMetrics(width); const t = page.q(".view-heading-title"); const d = page.q(".view-heading-description"); return { expectedTitle: m.titleSize, expectedDescription: m.descriptionSize, title: parseFloat(getComputedStyle(t).fontSize), description: parseFloat(getComputedStyle(d).fontSize) }; };
  const extent = (rects) => Math.max(...rects.map((r) => r.x + r.width)) - Math.min(...rects.map((r) => r.x));
  facts.one = { frames: oneFrames.length, heading: headingOf(page), centre: midpoint(oneFrames), top: top(oneFrames), title: page.q(".view-heading-title").textContent, pill: page.q(".view-name").textContent };
  facts.oneSizes = drawnSizes(extent(oneFrames));

  const level = () => page.q(".level").textContent;
  const before = { level: level(), heading: headingOf(page) };
  click(page.q('.controls button[aria-label="Zoom in"]'));
  await tick();
  facts.zoom = { before: before.level, after: level(), same: JSON.stringify(before.heading) === JSON.stringify(headingOf(page)) };
  const surface = page.q(".surface").getBoundingClientRect();
  click([...page.all(".controls button")].find((b) => b.textContent === "Fit"));
  await tick();
  const screen = page.q(".view-heading").getBoundingClientRect();
  facts.fit = { insideSurface: screen.top >= surface.top && screen.bottom <= surface.bottom && screen.left >= surface.left && screen.right <= surface.right };

  window.__frameWidth = 2810;
  await open(page, "wide");
  await tick();
  await tick();
  const wideFrames = frameRects(page);
  const wideTitle = page.q(".view-heading-title");
  const wideSurface = page.q(".surface").getBoundingClientRect();
  click([...page.all(".controls button")].find((b) => b.textContent === "Fit"));
  await tick();
  const wideScreen = page.q(".view-heading").getBoundingClientRect();
  facts.wide = { width: Math.max(...wideFrames.map((r) => r.x + r.width)) - Math.min(...wideFrames.map((r) => r.x)), heading: headingOf(page), top: top(wideFrames), fontSize: Number(wideTitle.getAttribute("font-size")), fitIncludes: wideScreen.top >= wideSurface.top && wideScreen.left >= wideSurface.left && wideScreen.right <= wideSurface.right };
  facts.wideSizes = drawnSizes(extent(wideFrames));
  window.__frameWidth = 0;

  await open(page, "two");
  const twoFrames = frameRects(page);
  facts.two = { frames: twoFrames.length, heading: headingOf(page), centre: midpoint(twoFrames), top: top(twoFrames) };

  await open(page, "untitled");
  facts.untitledView = headingOf(page);

  await open(page, "long");
  facts.long = { heading: headingOf(page), file: page.store.get("long"), wrap: (() => { const g = page.q(".view-heading"); const d = g.querySelector(".view-heading-description"); const box = d.getBBox(); const x = Number(g.dataset.x); const w = Number(g.dataset.width); return { lines: d.querySelectorAll("tspan").length, within: box.x >= x - 0.5 && box.x + box.width <= x + w + 0.5 }; })() };

  await open(page, "one");
  page.edit("one", viewJson(appOnly, { title: "Edited outside", description: "Shows the app." }));
  await tick();
  await tick();
  facts.external = page.q(".view-heading-title") && page.q(".view-heading-title").textContent;

  click(page.q(".view-name"));
  const fld = (kind) => page.q(".view-details-" + kind);
  facts.inline = { titleShown: !fld("title").hidden, value: fld("title").value, label: fld("title").labels[0].textContent };
  typeInto(fld("title"), "Retitled with Enter");
  press(fld("title"), "Enter");
  await tick();
  await tick();
  facts.retitledEnter = { text: JSON.parse(page.store.get("one")), heading: page.q(".view-heading-title").textContent, pill: page.q(".view-name").textContent };

  click(page.q(".view-name"));
  typeInto(fld("title"), "Retitled on blur");
  fld("title").dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
  await tick();
  await tick();
  facts.retitledBlur = JSON.parse(page.store.get("one")).title;
  press(fld("title"), "Escape");

  click(page.q(".view-name"));
  typeInto(fld("title"), "   ");
  press(fld("title"), "Enter");
  await tick();
  await tick();
  facts.cleared = { hasTitle: "title" in JSON.parse(page.store.get("one")), heading: headingOf(page).title };

  click(page.q(".view-name"));
  typeInto(fld("name"), "renamed");
  press(fld("name"), "Enter");
  await tick();
  await tick();
  facts.nameOnly = { has: page.store.has("renamed"), title: "title" in JSON.parse(page.store.get("renamed")) };

  const fresh = await mount({});
  await tick();
  click(fresh.q('.tree .row[data-path="app"] .reye'));
  await tick();
  click(fresh.q(".view-save"));
  facts.dialog = fresh.all(".view-dialog label .view-field-label").map((n) => n.textContent);
  facts.dialogHint = fresh.q(".view-field-title").placeholder;
  typeInto(fresh.q(".view-dialog .view-field-name"), "titled");
  typeInto(fresh.q(".view-dialog .view-field-title"), "  A heading  ");
  typeInto(fresh.q(".view-dialog .view-field-description"), "desc");
  click(fresh.q(".view-confirm"));
  await tick();
  facts.savedTitled = JSON.parse(fresh.store.get("titled"));
  facts.savedHeading = headingOf(fresh);

  const blank = await mount({});
  await tick();
  click(blank.q('.tree .row[data-path="app"] .reye'));
  await tick();
  click(blank.q(".view-save"));
  typeInto(blank.q(".view-dialog .view-field-name"), "blank");
  typeInto(blank.q(".view-dialog .view-field-title"), "   ");
  typeInto(blank.q(".view-dialog .view-field-description"), "desc");
  click(blank.q(".view-confirm"));
  await tick();
  facts.savedBlank = "title" in JSON.parse(blank.store.get("blank"));

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("the view heading", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "view-heading-look");
  }, scaledTimeout(180000));

  it("draws no heading on an empty canvas", () => {
    expect(f.emptyCanvas).toBe(true);
  });

  it("centres on the outer frame and sits the fixed gap above it", () => {
    expect(f.one.frames).toBe(1);
    expect(Math.abs(f.one.heading.centre - f.one.centre)).toBeLessThan(0.5);
    expect(Math.abs(f.one.heading.bottom - (f.one.top - 16))).toBeLessThan(0.5);
    expect(f.one.heading.width).toBe(720);
    expect(f.one.heading.insideWorld).toBe(true);
    expect(f.one.heading.pointerEvents).toBe("none");
    expect(f.one.title).toBe("One folder");
    expect(f.one.pill).toBe("one");
  });

  it("sizes the title from the diagram width and keeps the heading above it inside Fit", () => {
    expect(Math.round(f.wide.width)).toBe(2810);
    expect(Math.round(f.wide.fontSize)).toBe(62);
    expect(f.wide.heading.bottom).toBeLessThanOrEqual(f.wide.top);
    expect(f.wide.fitIncludes).toBe(true);
  });

  it("centres on the combined extent of two top-level frames", () => {
    expect(f.two.frames).toBe(2);
    expect(Math.abs(f.two.heading.centre - f.two.centre)).toBeLessThan(0.5);
    expect(Math.abs(f.two.heading.bottom - (f.two.top - 16))).toBeLessThan(0.5);
  });

  it("scales with the world and is inside the surface after Fit", () => {
    expect(f.zoom.after).not.toBe(f.zoom.before);
    expect(f.zoom.same).toBe(true);
    expect(f.fit.insideSurface).toBe(true);
  });

  it("shows the description alone for a view with no title", () => {
    expect(f.untitledView.title).toEqual([]);
    expect(f.untitledView.description).toEqual(["Only a description."]);
  });

  it("caps a long description at three lines ending in an ellipsis and keeps the file text", () => {
    expect(f.long.heading.description).toHaveLength(3);
    expect(f.long.heading.description[2].endsWith("…")).toBe(true);
    expect(f.long.heading.description[0].split(" ").length).toBeGreaterThan(5);
    expect(JSON.parse(f.long.file).description).toContain(
      Array.from({ length: 200 }, () => "word").join(" "),
    );
  });

  it("draws the title and description at the sizes the layout used", () => {
    expect(f.oneSizes.title).toBeCloseTo(f.oneSizes.expectedTitle, 1);
    expect(f.oneSizes.description).toBeCloseTo(
      f.oneSizes.expectedDescription,
      1,
    );
    expect(f.wideSizes.title).toBeCloseTo(f.wideSizes.expectedTitle, 1);
    expect(f.wideSizes.description).toBeCloseTo(
      f.wideSizes.expectedDescription,
      1,
    );
  });

  it("wraps a long description onto several lines within the heading rect", () => {
    expect(f.long.wrap.lines).toBeGreaterThan(1);
    expect(f.long.wrap.within).toBe(true);
  });

  it("redraws when the file text changes from outside", () => {
    expect(f.external).toBe("Edited outside");
  });

  it("edits the title in the card with Enter, ignores blur, and clears it when blank", () => {
    expect(f.inline.titleShown).toBe(true);
    expect(f.inline.value).toBe("Edited outside");
    expect(f.inline.label).toBe("Title");
    expect(f.retitledEnter.text.title).toBe("Retitled with Enter");
    expect(f.retitledEnter.text.commit).toBe(f.commit);
    expect(f.retitledEnter.text.steps).toHaveLength(2);
    expect(f.retitledEnter.heading).toBe("Retitled with Enter");
    expect(f.retitledEnter.pill).toBe("one");
    expect(f.retitledBlur).toBe("Retitled with Enter");
    expect(f.cleared.hasTitle).toBe(false);
    expect(f.cleared.heading).toEqual([]);
  });

  it("renames without writing a title", () => {
    expect(f.nameOnly.has).toBe(true);
    expect(f.nameOnly.title).toBe(false);
  });

  it("asks for the title in the save dialog and writes it only when filled", () => {
    expect(f.dialog).toEqual(["Name", "Title", "Description"]);
    expect(f.dialogHint).toBe("Heading shown above the diagram");
    expect(f.savedTitled.title).toBe("A heading");
    expect(Object.keys(f.savedTitled).slice(0, 3)).toEqual([
      "schema_version",
      "title",
      "description",
    ]);
    expect(f.savedHeading.title).toEqual(["A heading"]);
    expect(f.savedBlank).toBe(false);
  });
});
