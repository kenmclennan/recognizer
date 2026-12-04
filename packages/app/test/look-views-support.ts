import { committedScan } from "../../cli/test/support/index";
import { FAKE_WORKER, here } from "../src/look-page";
import { digestOf, scanProgram } from "./look-root";

const IDS = ["app/hub.py", "app/a.py", "lib/c.py", "lib/d.py", "lib/e.py"];
const OLD_IDS = [...IDS, "lib/deleted.py"];
const TEXT = "X = 1\n";
const HASH = digestOf(TEXT);

const edge = (from: string, to: string) => ({
  from,
  to,
  kind: "depends",
  line: 1,
  names: ["X"],
});

const NOW_EDGES = [
  edge("lib/c.py", "app/a.py"),
  edge("app/hub.py", "app/a.py"),
  edge("app/hub.py", "lib/c.py"),
  edge("app/hub.py", "lib/d.py"),
  edge("app/hub.py", "lib/e.py"),
];

const SCAN = {
  files: IDS.map((path) => ({ path, hash: HASH })),
  modules: IDS.map((id) => ({ id, kind: "module" })),
  edges: NOW_EDGES,
  foreign: [],
};

const envelope = committedScan();

export const OLD_DOCUMENT = {
  schema_version: envelope.schema_version,
  scanner: envelope.scanner,
  selection: envelope.selection,
  calls: [],
  test_imports: [],
  files: OLD_IDS.map((path) => ({ path, hash: HASH })),
  modules: OLD_IDS.map((id) => ({
    id,
    kind: "module",
    language: "python",
    members: [],
  })),
  edges: [
    edge("lib/c.py", "app/a.py"),
    edge("app/hub.py", "app/a.py"),
    edge("app/hub.py", "lib/e.py"),
  ],
  foreign: [],
  commit: "old1234",
  modified: false,
};

export const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["python"]) },
});

export const PRELUDE = (recording: unknown) => `
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { changeAnswers, changeWorld } from ${JSON.stringify(here("../test/look-change-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
import { parseViewFile } from ${JSON.stringify(here("../../cli/src/adapters/filesystem/view-translator.ts"))};
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recording = ${JSON.stringify(recording)};
const OLD_DOCUMENT = ${JSON.stringify(OLD_DOCUMENT)};

const commit = recording.loaded.scans[0].document.commit;
const copied = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { copied.push(text); } }, configurable: true });

const viewText = (steps, at, description = "d", extra) => JSON.stringify({ schema_version: extra ? 2 : 1, description, commit: at, ...(extra || {}), steps }, null, 2) + "\\n";
const pick = (module) => ({ kind: "pick", module });
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (rounds = 1) => { for (let i = 0; i < 6 * rounds; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const typeInto = (input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };
const host = document.getElementById("content");
let live = null;
let watcher = null;

const reset = () => { host.replaceChildren(); document.getElementById("footer").replaceChildren(); };

async function mount(files, extra = {}, options = {}) {
  watcher?.disconnect();
  live?.dispose();
  reset();
  const world = changeWorld({
    files: new Map(Object.entries(files)),
    present: reviveLoaded(recording.loaded).repository,
    documents: new Map(Object.entries(extra.documents || {})),
    renames: extra.renames || [],
    ...(extra.listError === undefined ? {} : { listError: extra.listError }),
    ...(extra.writeError === undefined ? {} : { writeError: extra.writeError }),
    refused: extra.refused || [],
  });
  const log = [];
  const footer = document.getElementById("footer");
  watcher = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        const rows = node.matches(".msg") ? [node] : [...node.querySelectorAll(".msg")];
        for (const row of rows) log.push(row.querySelector(".msg-text").textContent);
      }
    }
  });
  watcher.observe(footer, { childList: true, subtree: true });
  live = await drawRecording(host, recording, { answer: changeAnswers(world, pageAnswers(recording)), ...options });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const count = () => Number(/^(\\d+) of/.exec(document.getElementById("module-count").textContent)[1]);
  const countText = () => document.getElementById("module-count").textContent;
  const tray = () => [...footer.querySelectorAll(".message-list .msg")].map((row) => ({ text: row.querySelector(".msg-text").textContent, actions: [...row.querySelectorAll(".msg-act")].map((n) => n.textContent) }));
  const update = () => click(footer.querySelector(".message-list .msg-act"));
  const badge = () => ({ hidden: footer.querySelector(".bell-badge").hidden, count: footer.querySelector(".bell-badge").textContent });
  const posted = () => [...log];
  const published = () => live.sent().filter((c) => c.command === "publish_window_state").map((c) => c.args.state);
  const last = () => published().at(-1);
  const asked = (op, match = () => true) => live.sent().filter((c) => c.command === "core_call" && c.args.op === op && match(c.args.args || {})).length;
  const canvasKids = () => q(".canvas").children.length;
  const selected = () => all(".box.selected").map((n) => n.dataset.id);

  return { host, world, live, q, all, count, countText, tray, update, badge, posted, published, last, asked, canvasKids, selected };
}
`;
