import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, webkit } from "../../src/look-page";
import { notesScenario, PRELUDE } from "../look-notes-support";
import { lookRoot } from "../look-root";

const IDS = ["p/a.py", "p/b.py", "p/c.py", "p/d.py"];

const scenario = () => notesScenario(IDS, [["p/a.py", "p/b.py"]]);

const HARNESS = (recording: unknown) => `${PRELUDE(recording)}
const IDS = ${JSON.stringify(IDS)};
const NOTES = [
  { module: "p/c.py", text: "First stop", by: "Ken" },
  { module: "p/a.py", text: "Second stop", by: "Ken" },
  { module: "p/b.py", text: "Third stop", by: "Ken" },
];
const make = (extra) => JSON.stringify({ schema_version: 4, description: "d", commit, ...extra, notes: NOTES, steps: IDS.map((module) => ({ kind: "pick", module })) }, null, 2) + "\\n";

async function open(text) {
  const m = await mount({ order: text });
  const { q, all } = m;
  m.order = () => (m.saved("order").notes || []).map((n) => n.module);
  m.rows = () => all(".note-row").map((n) => n.dataset.path);
  m.numberCount = () => all(".note-row .note-number").length;
  m.bubble = () => q(".note-layer:not([hidden]) .note-bubble:not(.idle)");
  m.bubblePos = () => { const r = m.bubble().getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; };
  m.marks = () => all("[data-note-mark]").map((n) => [n.dataset.noteMark, n.querySelectorAll("svg.i path").length, n.textContent.trim(), n.classList.contains("active")]);
  m.open = async () => { click(q(".view-list")); click(all(".view-item")[0]); await tick(3); };
  m.notesPanel = async () => { click(q(".rail-notes")); await tick(); };
  m.drag = async (from, toRow, below) => {
    const handle = all(".note-row")[from];
    const target = all(".note-row")[toRow].getBoundingClientRect();
    const start = handle.getBoundingClientRect();
    const y = below ? target.bottom - 2 : target.top + 2;
    const fire = (type, clientY) => handle.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true, clientX: start.left + 30, clientY }));
    fire("pointerdown", start.top + start.height / 2);
    for (let i = 1; i <= 5; i += 1) { fire("pointermove", start.top + ((y - start.top) * i) / 5); await frame(); }
    return { fire, y };
  };
  return m;
}

const facts = {};
(async () => {
  const m = await open(make({}));
  await m.open();
  facts.landing = { text: m.bubble() && m.bubble().querySelector(".note-text").textContent, position: m.bubble() && m.bubble().querySelector(".note-position").textContent };
  await m.notesPanel();
  facts.panel = { rows: m.rows(), numbers: m.numberCount(), draggable: m.all(".note-row.draggable").length, handles: m.all(".note-handle").length, toggle: m.q(".notes-order-toggle") };
  facts.marks = m.marks();

  const drag = await m.drag(0, 2, true);
  drag.fire("pointerup", drag.y);
  await tick();
  facts.dragged = { rows: m.rows(), file: m.order(), numbers: m.numberCount() };
  await m.undo();
  facts.undone = { rows: m.rows(), file: m.order() };

  const cancel = await m.drag(0, 2, true);
  press("Escape");
  cancel.fire("pointerup", cancel.y);
  await tick();
  facts.escaped = { rows: m.rows(), file: m.order() };

  const same = await m.drag(1, 1, false);
  same.fire("pointerup", same.y);
  await tick();
  facts.sameSpot = m.order();

  const w = await open(make({}));
  await w.open();
  facts.step = { first: w.bubble().querySelector(".note-position").textContent, prevDisabled: w.bubble().querySelector(".note-previous").disabled };
  const before = w.bubblePos();
  click(w.bubble().querySelector(".note-next"));
  await tick(10);
  const after = w.bubblePos();
  facts.step.second = w.bubble().querySelector(".note-position").textContent;
  facts.step.text = w.bubble().querySelector(".note-text").textContent;
  facts.step.stayed = [before, after];
  press("ArrowRight");
  await tick(10);
  facts.step.third = w.bubble().querySelector(".note-position").textContent;
  facts.step.nextDisabled = w.bubble().querySelector(".note-next").disabled;
  press("ArrowLeft");
  await tick(10);
  facts.step.back = w.bubble().querySelector(".note-position").textContent;
  facts.step.marks = w.marks();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack + " FACTS " + JSON.stringify(facts)); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("notes in order", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "notes-order");
  }, scaledTimeout(240000));

  it("lands on note 1 with its bubble open when a view with notes opens", () => {
    expect(f.landing).toEqual({ text: "First stop", position: "1 of 3" });
  });

  it("lists the panel rows in list order with no numbers, each draggable as a whole with no handle strip and no order toggle", () => {
    expect(f.panel.rows).toEqual(["p/c.py", "p/a.py", "p/b.py"]);
    expect(f.panel.numbers).toBe(0);
    expect(f.panel.draggable).toBe(3);
    expect(f.panel.handles).toBe(0);
    expect(f.panel.toggle).toBeNull();
  });

  it("draws one plain sticky-note icon per box, the open one highlighted", () => {
    expect(f.marks).toEqual([
      ["p/a.py", 2, "", false],
      ["p/b.py", 2, "", false],
      ["p/c.py", 2, "", true],
    ]);
  });

  it("reorders by a real pointer drag and writes the file", () => {
    expect(f.dragged.rows).toEqual(["p/a.py", "p/b.py", "p/c.py"]);
    expect(f.dragged.file).toEqual(["p/a.py", "p/b.py", "p/c.py"]);
    expect(f.dragged.numbers).toBe(0);
  });

  it("cancels on Escape and does nothing when dropped on its own place", () => {
    expect(f.escaped.file).toEqual(f.undone.file);
    expect(f.sameSpot).toEqual(f.undone.file);
  });

  it("(non-gating) restores the order from the footer Undo", () => {
    expect(f.undone.file).toEqual(["p/c.py", "p/a.py", "p/b.py"]);
    expect(f.undone.rows).toEqual(["p/c.py", "p/a.py", "p/b.py"]);
  });

  it("steps with Next and the arrows, keeps the bubble where it was and disables the ends", () => {
    expect(f.step.first).toBe("1 of 3");
    expect(f.step.prevDisabled).toBe(true);
    expect(f.step.second).toBe("2 of 3");
    expect(f.step.text).toBe("Second stop");
    expect(f.step.stayed[1]).toEqual(f.step.stayed[0]);
    expect(f.step.third).toBe("3 of 3");
    expect(f.step.nextDisabled).toBe(true);
    expect(f.step.back).toBe("2 of 3");
  });
});
