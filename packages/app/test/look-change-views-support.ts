import { committedScan } from "../../cli/test/support/index";
import { FAKE_WORKER, here } from "../src/look-page";
import { digestOf, scanProgram } from "./look-root";

const IDS = ["p/a.py", "p/b.py", "p/c.py", "p/d.py"];
const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);

const SELECTION = {
  extensions: [".py"],
  skip_directory_names: [] as string[],
  skip_directory_prefixes: [],
  skip_directory_suffixes: [],
  skip_directories_containing: [],
  skip_file_globs: [],
  input_file_globs: [],
};

const EDGE = {
  from: "p/a.py",
  to: "p/b.py",
  kind: "depends",
  line: 1,
  names: ["f"],
};

const SCAN = {
  selection: SELECTION,
  files: IDS.map((path) => ({ path, hash: HASH })),
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
  edges: [EDGE],
  foreign: [],
};

const envelope = committedScan();

const documentOf = (
  commit: string,
  ids: string[],
  edge: Record<string, unknown>,
  selection = SELECTION,
) => ({
  schema_version: envelope.schema_version,
  scanner: envelope.scanner,
  selection,
  calls: [],
  test_imports: [],
  files: ids.map((path) => ({ path, hash: HASH })),
  modules: ids.map((id) => ({
    id,
    kind: "module",
    language: "python",
    members: [],
  })),
  edges: [edge],
  foreign: [],
  commit,
  modified: false,
});

export const BASE_DOCUMENT = documentOf("ba5e999", [...IDS, "p/gone.py"], EDGE);

const UNION_SELECTION = { ...SELECTION, skip_directory_names: ["tests"] };

export const UNION_DOCUMENTS = {
  feed012: [
    documentOf(
      "feed012",
      ["p/a.py", "p/b.py", "p/added.py", "p/new.py"],
      { ...EDGE, from: "p/added.py", to: "p/a.py" },
      UNION_SELECTION,
    ),
  ],
  ba5e999: [
    documentOf(
      "ba5e999",
      ["p/a.py", "p/b.py", "p/gone.py", "p/old.py"],
      { ...EDGE, from: "p/gone.py", to: "p/a.py" },
      UNION_SELECTION,
    ),
  ],
};

export const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null, watch_responsibilities: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
  },
});

export const PRELUDE = (recording: unknown) => `
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { changeAnswers, changeWorld } from ${JSON.stringify(here("../test/look-change-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recording = ${JSON.stringify(recording)};
const BASE_DOCUMENT = ${JSON.stringify(BASE_DOCUMENT)};
const UNION_DOCUMENTS = ${JSON.stringify(UNION_DOCUMENTS)};

const commit = recording.loaded.scans[0].document.commit;
const make = (extra, steps) => JSON.stringify({ schema_version: 4, description: "d", commit, ...extra, steps: steps || [{ kind: "pick", module: "p/a.py" }] }, null, 2) + "\\n";
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (rounds = 1) => { for (let i = 0; i < 6 * rounds; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const count = () => document.getElementById("module-count").textContent;
let live = null;

const reset = () => { host.replaceChildren(); document.getElementById("footer").replaceChildren(); };

async function draw(world, extra = {}) {
  reset();
  live = await drawRecording(host, recording, { answer: changeAnswers(world, pageAnswers(recording)), ...extra });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const lines = () => [...document.querySelectorAll("#footer .message-list .msg")];

  return { host, world, q, all, lines, count };
}

async function mount(files, ranges = {}, documents = {}, reasons = {}, extra = {}) {
  const world = changeWorld({
    files: new Map(Object.entries(files)),
    present: reviveLoaded(recording.loaded).repository,
    ranges: new Map(Object.entries(ranges)),
    documents: new Map(Object.entries(documents)),
    reasons: new Map(Object.entries(reasons)),
  });

  return draw(world, extra);
}

const facts = {};
const legendRows = (m) => m.all(".canvas-legend .change-legend-row").filter((r) => !r.hidden).map((r) => r.textContent);
const openLegend = (m) => click(m.all("button").find((b) => b.textContent === "Legend"));
const markOf = (b) => b.classList.contains("mark-added") ? "added" : b.classList.contains("mark-modified") ? "modified" : b.classList.contains("mark-renamed") ? "renamed" : b.classList.contains("mark-removed") ? "removed" : "";
const openFirst = async (m) => { click(m.q(".view-list")); click(m.q(".view-item")); await tick(3); };
const range = (changes, extra = {}) => ({ baseCommit: "ba5e999", headCommit: "feed012", merged: false, changes, ...extra });

`;
