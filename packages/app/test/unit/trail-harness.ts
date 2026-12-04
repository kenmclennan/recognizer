import { here } from "../../src/look-page";
import { digestOf, type LookScenario, scanProgram } from "../look-root";

const edge = (from: string, to: string, name: string) => ({
  from,
  to,
  kind: "depends",
  line: 1,
  names: [name],
});

const IDS = ["app/hub.py", "lib/a.py", "lib/b.py", "lib/c.py", "lib/d.py"];

const TEXT = "X = 1\n";

const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: IDS.map((id) => ({ id, kind: "module" })),
  edges: [
    edge("app/hub.py", "lib/a.py", "A"),
    edge("app/hub.py", "lib/b.py", "B"),
    edge("lib/a.py", "lib/c.py", "C"),
    edge("lib/c.py", "lib/d.py", "D"),
    edge("lib/b.py", "lib/d.py", "D"),
  ],
  foreign: [],
};

export const trailScenario = (): LookScenario => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["python"]) },
});

export type Snap = {
  shown: number;
  strips: string[];
  widths: number[];
  crumbs: string[];
  seps: string[];
  dots: number;
  chevron: number | null;
  overflows: boolean | null;
  active: boolean[];
  followed: string[][];
  kbd: string[][];
  heads: string[];
  route: boolean | null;
  routeTitle: string | null;
  canvas: number;
  outlined: string[];
  dimOutlined: number;
  onCanvas: string[];
  total: number;
};

export const trailHarness = (
  recording: unknown,
  steps: string,
  fakeWorker: string,
): string => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
${fakeWorker}
const recording = ${JSON.stringify(recording)};

const KEY = "recognizer.panel-widths";
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const keyOn = (node, key) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  node.dispatchEvent(event);
  return event;
};

let current = null;
const q = (selector) => current.wrap.querySelector(selector);
const qa = (selector) => [...current.wrap.querySelectorAll(selector)];
const seenAtDocument = [];
document.addEventListener("keydown", (event) => seenAtDocument.push(event.key));

async function mount(width, widths) {
  if (current) {
    current.drawn.dispose();
    current.wrap.remove();
  }
  localStorage.setItem(KEY, JSON.stringify(widths));
  const wrap = document.createElement("div");
  wrap.style.cssText = "flex:none;height:800px;display:flex;flex-direction:column;width:" + width + "px";
  document.getElementById("content").append(wrap);
  const drawn = await drawRecording(wrap, recording);
  current = { wrap, drawn };
  await tick();
  click(q('.tree .row[data-path="app"] .name'));
  click(q('.tree .row[data-path="lib"] .name'));
  click(q('.tree .row[data-path="app/hub.py"] .reye'));
  await tick();
  click(q('.box[data-id="app/hub.py"] .box-body'));
  await tick();
  click(q('.selection-bar [aria-label^="Dependencies"]'));
  await tick();
}
const inspector = () => q(".inspector");
const panels = () => qa(".inspector-panel");
const rowIn = (index, id, relation) => panels()[index].querySelector('.row[data-id="' + id + '"][data-follow="' + relation + '"]');
const activePanel = () => panels().find((p) => p.classList.contains("active"));
const followActive = async (id, relation = "uses") => {
  click(arrowOf(activePanel().querySelector('.row[data-id="' + id + '"][data-follow="' + relation + '"]')));
  await tick();
};
const arrowOf = (row) => row.parentElement.querySelector(".follow");
const follow = async (index, id, relation = "uses") => { click(arrowOf(rowIn(index, id, relation))); await tick(); };
const canvasCell = () => q(".explorer").children[2];
const snap = () => ({
  shown: panels().length,
  strips: qa(".inspector-strip").map((s) => s.title),
  widths: panels().map((p) => Math.round(p.getBoundingClientRect().width)),
  crumbs: qa(".inspector-crumbs .crumb").map((c) => c.textContent),
  seps: qa(".inspector-crumbs .crumb-sep").map((c) => c.textContent),
  dots: qa(".inspector-crumbs .crumb .disc").length,
  chevron: (() => { const c = q(".inspector-crumbs .crumb-chevron"); return c ? Math.round(c.getBoundingClientRect().width) : null; })(),
  overflows: q(".crumb-steps") ? q(".crumb-steps").scrollWidth > q(".crumb-steps").clientWidth : null,
  active: panels().map((p) => p.classList.contains("active")),
  followed: panels().map((p) => [...p.querySelectorAll(".row.followed")].map((r) => r.dataset.id)),
  kbd: panels().map((p) => [...p.querySelectorAll(".row.kbd")].map((r) => r.dataset.id + ":" + r.dataset.follow)),
  heads: panels().map((p) => p.querySelector(".ih-name").textContent),
  route: q(".crumb-route") ? q(".crumb-route").disabled : null,
  routeTitle: q(".crumb-route") ? q(".crumb-route").title : null,
  canvas: Math.round(canvasCell().getBoundingClientRect().width),
  outlined: qa(".box.trail").map((n) => n.dataset.id),
  dimOutlined: qa(".box.trail.dim").length,
  onCanvas: qa(".box").map((n) => n.dataset.id),
  total: Math.round(q(".inspector").getBoundingClientRect().width),
});
const checked = (index, id, relation) => rowIn(index, id, relation).querySelector(".reye").getAttribute("aria-pressed");

const facts = {};

${steps}
`;
