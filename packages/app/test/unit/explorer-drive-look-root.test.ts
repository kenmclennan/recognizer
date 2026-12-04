import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const IDS = [
  "app/hub.py",
  "app/m1.py",
  "app/m2.py",
  "app/m3.py",
  "lib/a.py",
  "lib/b.py",
];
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
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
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
const recording = ${JSON.stringify(recording)};

const viewText = JSON.stringify({ schema_version: 1, description: "d", commit: null, steps: [{ kind: "pick", module: "app/hub.py" }] }, null, 2) + "\\n";
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const footerHost = document.getElementById("footer");
const q = (selector) => host.querySelector(selector);
const facts = {};

const lineNode = () => [...footerHost.querySelectorAll(".message-list .msg")].find((row) => row.querySelector(".msg-act")) ?? null;
const lineText = () => { const row = lineNode(); return row === null ? null : row.querySelector(".msg-text").textContent; };

async function open(views) {
  host.replaceChildren();
  footerHost.replaceChildren();
  const pages = pageAnswers(recording, { views });
  const answer = (command, args) => command === "answer_window_drive" ? null : pages(command, args);
  const drawn = await drawRecording(host, recording, { answer });
  await tick();
  const published = () => drawn.sent().filter((c) => c.command === "publish_window_state").map((c) => c.args.state);
  const last = () => published().at(-1);
  let requests = 0;
  const drive = async (action, args = [], options = {}, by = "Claude") => {
    requests += 1;
    const request = requests;
    const bridge = window.__lookBridge;
    for (const id of bridge.listening.get("window-drive") || []) bridge.callbacks.get(id)({ event: "window-drive", id, payload: { request, action, args, options, by } });
    for (let i = 0; i < 40; i++) {
      const found = drawn.sent().find((c) => c.command === "answer_window_drive" && c.args.request === request);
      if (found) {
        const a = found.args.answer;
        return a.status === "done" ? { status: "done", summary: a.result.summary, changed: a.result.changed } : { status: "refused", reason: a.reason };
      }
      await frame();
    }
    throw new Error("no answer for " + action);
  };
  return { drawn, last, drive, published };
}

(async () => {
  const first = await open([{ name: "overview", text: viewText }]);
  const { last, drive } = first;

  facts.addDone = await drive("add", ["app/m1.py", "app/m2.py", "app/m3.py", "lib/a.py"]);
  await tick();
  facts.afterAdd = last().modules;
  facts.line = lineText();
  facts.undoButton = lineNode().querySelector(".msg-act").textContent;
  facts.role = footerHost.querySelector(".message-toast").getAttribute("role");
  facts.backTitle = q(".view-back").title;
  facts.backAria = q(".view-back").getAttribute("aria-label");

  click(lineNode().querySelector(".msg-act"));
  await tick();
  facts.afterUndo = last().modules;
  facts.lineAfterUndo = lineText();
  facts.forwardTitle = q(".view-forward").title;
  facts.backAfterUndo = q(".view-back").title;

  click(q(".view-forward"));
  await tick();
  facts.afterForward = last().modules;
  facts.lineAfterForward = lineText();

  facts.noop = await drive("add", ["app/m1.py"]);
  facts.lineAfterNoop = lineText();

  facts.unknownModule = await drive("add", ["app/m1.py", "app/zzz.py"]);
  facts.unknownView = await drive("open-view", ["nope"]);
  facts.unknownFolder = await drive("fold", ["nowhere"]);
  facts.afterRefusals = last().modules;

  await drive("add", ["app/hub.py"]);
  await tick();
  facts.lineBeforeUser = lineText();
  click(q('.tree .row[data-path="app"] .name'));
  click(q('.tree .row[data-path="lib"] .name'));
  await tick();
  click(q('.tree .row[data-path="lib/b.py"] .reye'));
  await tick();
  facts.lineAfterUser = lineText();
  facts.backAfterUser = q(".view-back").title;

  facts.removeDone = await drive("remove", ["lib/b.py"]);
  await tick();
  facts.afterRemove = last().modules;
  facts.foldDone = await drive("fold", ["lib"]);
  await tick();
  facts.afterFold = last().folded;
  facts.unfoldDone = await drive("fold", ["lib"], { off: true });
  await tick();
  facts.afterUnfold = last().folded;
  facts.focusDone = await drive("focus", ["app"]);
  await tick();
  facts.afterFocus = last().focus;
  facts.selectDone = await drive("select", ["app/hub.py"]);
  await tick();
  facts.afterSelect = last().selection;
  facts.trailDone = await drive("trail", ["uses", "lib/a.py"]);
  await tick();
  facts.afterTrail = last().trail.map((p) => p.selection && p.selection.id);
  facts.trailNotNeighbour = await drive("trail", ["uses", "app/m1.py"]);
  facts.clearBad = await drive("clear", ["everything"]);
  facts.clearSelection = await drive("clear", ["selection"]);
  await tick();
  facts.afterClearSelection = last().selection;
  facts.clearAll = await drive("clear", ["all"]);
  await tick();
  facts.afterClearAll = last().modules;

  facts.openViewDone = await drive("open-view", ["overview"]);
  await tick();
  facts.afterOpenView = { view: last().view, modules: last().modules };
  first.drawn.dispose();

  const second = await open([]);
  await tick();
  facts.secondUntouched = second.published().length === 0 || second.last().modules.length === 0;
  facts.otherModules = second.published().length === 0 ? [] : second.last().modules;
  second.drawn.dispose();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Answer =
  | { status: "done"; summary: string; changed: boolean }
  | { status: "refused"; reason: string };

type Facts = {
  addDone: Answer;
  afterAdd: string[];
  line: string | null;
  undoButton: string;
  role: string;
  backTitle: string;
  backAria: string;
  secondUntouched: boolean;
  afterUndo: string[];
  lineAfterUndo: string | null;
  forwardTitle: string;
  backAfterUndo: string;
  afterForward: string[];
  lineAfterForward: string | null;
  noop: Answer;
  lineAfterNoop: string | null;
  unknownModule: Answer;
  unknownView: Answer;
  unknownFolder: Answer;
  afterRefusals: string[];
  lineBeforeUser: string | null;
  lineAfterUser: string | null;
  backAfterUser: string;
  removeDone: Answer;
  afterRemove: string[];
  foldDone: Answer;
  afterFold: string[];
  unfoldDone: Answer;
  afterUnfold: string[];
  focusDone: Answer;
  afterFocus: string | null;
  selectDone: Answer;
  afterSelect: { kind: string; id: string } | null;
  trailDone: Answer;
  afterTrail: (string | null)[];
  trailNotNeighbour: Answer;
  clearBad: Answer;
  clearSelection: Answer;
  afterClearSelection: unknown;
  clearAll: Answer;
  afterClearAll: string[];
  openViewDone: Answer;
  afterOpenView: { view: string | null; modules: string[] };
  otherModules: string[];
};

describe.skipIf(webkit === undefined)("driving a window", () => {
  let f: Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "drive");
  }, scaledTimeout(120000));

  it("add answers done and puts the files on the canvas", () => {
    expect(f.addDone).toEqual({
      status: "done",
      summary: "added 4 files",
      changed: true,
    });
    expect(f.afterAdd).toEqual([
      "app/m1.py",
      "app/m2.py",
      "app/m3.py",
      "lib/a.py",
    ]);
  });

  it("posts a message with an Undo action and announces it through the toast", () => {
    expect(f.line).toContain("Claude added 4 files");
    expect(f.undoButton).toBe("Undo");
    expect(f.role).toBe("status");
  });

  it("labels the Back button as the agent's change", () => {
    expect(f.backTitle).toBe("Back - undo Claude: added 4 files");
    expect(f.backAria).toBe(f.backTitle);
  });

  it("Undo steps back one entry and withdraws the action", () => {
    expect(f.afterUndo).toEqual([]);
    expect(f.lineAfterUndo).toBeNull();
    expect(f.backAfterUndo).toBe("Back");
  });

  it("names the agent on the Forward button after going back", () => {
    expect(f.forwardTitle).toBe("Forward - redo Claude: added 4 files");
  });

  it("Forward redoes the change and clears the line", () => {
    expect(f.afterForward).toHaveLength(4);
    expect(f.lineAfterForward).toBeNull();
  });

  it("a command that changes nothing answers nothing changed and shows no line", () => {
    expect(f.noop).toEqual({
      status: "done",
      summary: "nothing changed",
      changed: false,
    });
    expect(f.lineAfterNoop).toBeNull();
  });

  it("refuses an unknown file, view or folder and leaves the window unchanged", () => {
    expect(f.unknownModule).toEqual({
      status: "refused",
      reason: "no file app/zzz.py in the scan",
    });
    expect(f.unknownView).toEqual({
      status: "refused",
      reason: "no saved view named nope",
    });
    expect(f.unknownFolder.status).toBe("refused");
    expect(f.afterRefusals).toHaveLength(4);
  });

  it("clears the line on the user's own change and labels that entry plainly", () => {
    expect(f.lineBeforeUser).toContain("Claude added 1 file");
    expect(f.lineAfterUser).toBeNull();
    expect(f.backAfterUser).toBe("Back");
  });

  it("applies remove, fold, unfold, focus and select", () => {
    expect(f.removeDone.status).toBe("done");
    expect(f.afterRemove).not.toContain("lib/b.py");
    expect(f.foldDone).toMatchObject({ summary: "folded 1 folder" });
    expect(f.afterFold).toEqual(["lib"]);
    expect(f.unfoldDone).toMatchObject({ summary: "unfolded 1 folder" });
    expect(f.afterUnfold).toEqual([]);
    expect(f.focusDone).toMatchObject({ summary: "focused app" });
    expect(f.afterFocus).toBe("app");
    expect(f.selectDone).toMatchObject({ summary: "selected app/hub.py" });
    expect(f.afterSelect).toEqual({ kind: "module", id: "app/hub.py" });
  });

  it("follows a trail relation, and refuses a file that is not a neighbour", () => {
    expect(f.trailDone).toMatchObject({ status: "done" });
    expect(f.afterTrail).toEqual(["app/hub.py", "lib/a.py"]);
    expect(f.trailNotNeighbour).toEqual({
      status: "refused",
      reason: "app/m1.py is not a direct dependency of lib/a.py",
    });
  });

  it("clears selection and all, and refuses another word", () => {
    expect(f.clearBad.status).toBe("refused");
    expect(f.clearSelection).toMatchObject({ summary: "cleared selection" });
    expect(f.afterClearSelection).toBeNull();
    expect(f.clearAll).toMatchObject({ summary: "cleared the canvas" });
    expect(f.afterClearAll).toEqual([]);
  });

  it("opens a saved view", () => {
    expect(f.openViewDone).toMatchObject({
      status: "done",
      summary: "opened view overview",
    });
    expect(f.afterOpenView).toEqual({
      view: "overview",
      modules: ["app/hub.py"],
    });
  });

  it("leaves another window untouched", () => {
    expect(f.secondUntouched).toBe(true);
    expect(f.otherModules).toEqual([]);
  });
});
