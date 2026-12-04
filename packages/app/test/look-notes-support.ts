import { FAKE_WORKER, here } from "../src/look-page";
import { digestOf, type LookScenario, scanProgram } from "./look-root";

const TEXT = "def f():\n    return 1\n";

export const notesScenario = (
  ids: string[],
  edges: [string, string][],
): LookScenario => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null, watch_responsibilities: null },
  files: Object.fromEntries(ids.map((id) => [id, TEXT])),
  programs: {
    "recognizer-scan-typescript": scanProgram(
      {
        files: ids.map((path) => ({ path, hash: digestOf(TEXT) })),
        modules: ids.map((id) => ({ id, kind: "module", members: [] })),
        edges: edges.map(([from, to]) => ({
          from,
          to,
          kind: "depends",
          line: 1,
          names: ["X"],
        })),
        foreign: [],
      },
      ["python"],
    ),
  },
});

export const PRELUDE = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { changeAnswers, changeWorld } from ${JSON.stringify(here("../test/look-change-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recording = ${JSON.stringify(recording)};

const commit = recording.loaded.scans[0].document.commit;
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (rounds = 1) => { for (let i = 0; i < 6 * rounds; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const press = (key, extra = {}, target = document.body) => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra }));
const host = document.getElementById("content");
const footerHost = document.getElementById("footer");

async function mount(files) {
  host.replaceChildren();
  footerHost.replaceChildren();
  const world = changeWorld({
    files: new Map(Object.entries(files)),
    present: reviveLoaded(recording.loaded).repository,
  });
  const pages = changeAnswers(world, pageAnswers(recording));
  const answer = (command, args) => command === "core_call" && args.op === "view.author" ? { ok: "Ken" } : pages(command, args);
  await drawRecording(host, recording, { answer });
  await tick(2);
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const saved = (name) => JSON.parse(world.files.get(name));
  const rows = () => [...footerHost.querySelectorAll(".message-list .msg")];
  const undoRow = () => rows().filter((row) => row.querySelector(".msg-act")).at(-1) ?? null;
  const undo = async () => { click(undoRow().querySelector(".msg-act")); await tick(); };
  return { world, q, all, saved, rows, undoRow, undo };
}
`;
