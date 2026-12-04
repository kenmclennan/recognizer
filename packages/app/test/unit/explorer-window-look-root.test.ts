import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const IDS = ["app/hub.py", "lib/a.py", "lib/b.py"];
const TEXT = "X = 1\n";

const edge = (from: string, to: string, name: string) => ({
  from,
  to,
  kind: "depends",
  line: 1,
  names: [name],
});

const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: IDS.map((id) => ({ id, kind: "module" })),
  edges: [
    edge("app/hub.py", "lib/a.py", "A"),
    edge("app/hub.py", "lib/b.py", "B"),
  ],
  foreign: [],
};

const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["python"]) },
});

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const plainWorker = window.__fakeWorker;
window.__fakeWorker = () => {
  const worker = plainWorker();
  const listen = worker.addEventListener.bind(worker);
  const routed = (node) => {
    for (const line of node.edges || []) line.sections = [{ startPoint: { x: 20, y: 20 }, endPoint: { x: 120, y: 90 } }];
    for (const child of node.children || []) routed(child);
  };
  worker.addEventListener = (type, listener) => listen(type, (event) => { routed(event.data.data); listener(event); });
  return worker;
};
const recording = ${JSON.stringify(recording)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

const facts = {};

(async () => {
  const wrap = document.createElement("div");
  wrap.style.cssText = "flex:none;height:800px;display:flex;flex-direction:column;width:1800px";
  document.getElementById("content").append(wrap);
  localStorage.setItem("recognizer.panel-widths", JSON.stringify({ tree: 280, inspector: 340 }));
  const drawn = await drawRecording(wrap, recording, { answer: pageAnswers(recording, { views: [] }) });
  const published = () => drawn.sent().filter((c) => c.command === "publish_window_state").map((c) => c.args.state);
  const last = () => published().at(-1);
  const q = (selector) => wrap.querySelector(selector);
  await tick();

  facts.opening = last();

  click(q('.tree .row[data-path="app"] .name'));
  click(q('.tree .row[data-path="lib"] .name'));
  click(q('.tree .row[data-path="app/hub.py"] .reye'));
  click(q('.tree .row[data-path="lib/a.py"] .reye'));
  await tick();
  click(q('.frame-label[data-kind="folder"][data-id="lib"]'));
  await tick();
  key("z");
  await tick();
  facts.closedBeforeEdge = last();
  click(q('.line-hit[data-kind="edge"]'));
  await tick();
  facts.closedAfterEdge = last();
  click(q('.box[data-id="app/hub.py"] .box-body'));
  await tick();
  click(q('.selection-bar [aria-label^="Dependencies"]'));
  await tick();
  click(q('.row[data-id="lib/a.py"][data-follow="uses"]').parentElement.querySelector(".follow"));
  await tick();

  facts.arrived = last();
  facts.arrivedKeys = Object.keys(facts.arrived).sort();

  const before = published().length;
  click(q(".itabs button.on"));
  await tick();
  facts.unchanged = published().length - before;

  const beforeTab = published().length;
  click(q('.selection-bar [aria-label^="Contents"]'));
  await tick();
  facts.afterTab = { added: published().length - beforeTab, state: last() };

  facts.openBeforeEdge = last();
  click(q('.line-hit[data-kind="edge"]'));
  await tick();
  facts.openAfterEdge = last();

  const all = published();
  facts.publishedCount = all.length;
  facts.neverTwiceInARow = all.every((state, index) => index === 0 || JSON.stringify(state) !== JSON.stringify(all[index - 1]));

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Panel = {
  selection: { kind: string; id: string } | null;
  relation: string | null;
  tab: string;
  active: boolean;
};

type State = {
  view: string | null;
  modules: string[];
  folded: string[];
  focus: string | null;
  selection: { kind: string; id: string } | null;
  trail: Panel[];
  inspector: { open: boolean; tab: string };
};

type Facts = {
  opening: State;
  arrived: State;
  arrivedKeys: string[];
  unchanged: number;
  afterTab: { added: number; state: State };
  neverTwiceInARow: boolean;
  publishedCount: number;
  closedBeforeEdge: State;
  closedAfterEdge: State;
  openBeforeEdge: State;
  openAfterEdge: State;
};

describe.skipIf(webkit === undefined)("the window's published state", () => {
  let f: Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "window");
  }, scaledTimeout(120000));

  it("selecting an edge with the inspector closed leaves it closed", () => {
    expect(f.closedBeforeEdge.inspector.open).toBe(false);
    expect(f.closedAfterEdge.selection?.kind).toBe("edge");
    expect(f.closedAfterEdge.inspector).toEqual(f.closedBeforeEdge.inspector);
    expect(f.closedAfterEdge.trail).toEqual(f.closedBeforeEdge.trail);
  });

  it("selecting an edge with the inspector open on a module keeps that module showing", () => {
    expect(f.openBeforeEdge.inspector.open).toBe(true);
    expect(f.openBeforeEdge.trail[0].selection).toEqual({
      kind: "module",
      id: "app/hub.py",
    });
    expect(f.openAfterEdge.selection?.kind).toBe("edge");
    expect(f.openAfterEdge.inspector).toEqual(f.openBeforeEdge.inspector);
    expect(f.openAfterEdge.trail).toEqual(f.openBeforeEdge.trail);
  });

  it("publishes once the window has rendered, with nothing on the canvas", () => {
    expect(f.opening.modules).toEqual([]);
    expect(f.opening.trail).toHaveLength(1);
    expect(f.opening.inspector.open).toBe(false);
  });

  it("holds the fields `recognizer window` documents, without id or folder", () => {
    expect(f.arrivedKeys).toEqual([
      "focus",
      "folded",
      "inspector",
      "modules",
      "selection",
      "trail",
      "view",
    ]);
  });

  it("holds the modules, fold, selection, a two-panel trail and the Dependencies tab", () => {
    expect(f.arrived.modules).toEqual(["app/hub.py", "lib/a.py"]);
    expect(f.arrived.folded).toEqual(["lib"]);
    expect(f.arrived.focus).toBeNull();
    expect(f.arrived.selection).toEqual({ kind: "module", id: "app/hub.py" });
    expect(f.arrived.trail).toHaveLength(2);
    expect(f.arrived.trail.map((panel) => panel.active)).toEqual([false, true]);
    expect(f.arrived.trail[1]?.relation).toBe("uses");
    expect(f.arrived.trail[1]?.selection).toEqual({
      kind: "module",
      id: "lib/a.py",
    });
    expect(f.arrived.inspector).toEqual({ open: true, tab: "dependencies" });
  });

  it("publishes nothing for a render that changes nothing", () => {
    expect(f.publishedCount).toBeGreaterThan(1);
    expect(f.unchanged).toBe(0);
    expect(f.neverTwiceInARow).toBe(true);
  });

  it("publishes a tab change that made no history record", () => {
    expect(f.afterTab.added).toBeGreaterThan(0);
    expect(f.afterTab.state.inspector.tab).toBe("contents");
  });
});
