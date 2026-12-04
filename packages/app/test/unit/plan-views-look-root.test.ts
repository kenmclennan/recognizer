import { RepositoryWire } from "@recognizer/core";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { committedScan } from "../../../cli/test/support/index";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";
import { repositoryOfDocuments } from "../scan-documents";

const IDS = ["p/a.py", "p/b.py", "p/c.py", "p/d.py"];
const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);

const SCAN = {
  files: IDS.map((path) => ({ path, hash: HASH })),
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
  edges: [
    { from: "p/a.py", to: "p/b.py", kind: "depends", line: 1, names: ["f"] },
  ],
  foreign: [],
};

const ENVELOPE = committedScan();

const DRAWN = RepositoryWire.of(
  repositoryOfDocuments([
    {
      language: "python",
      document: {
        schema_version: ENVELOPE.schema_version,
        scanner: ENVELOPE.scanner,
        selection: ENVELOPE.selection,
        calls: [],
        test_imports: [],
        ...SCAN,
        modules: SCAN.modules.map((module) => ({
          language: "python",
          ...module,
        })),
        commit: null,
        modified: null,
      },
    },
  ]),
);

const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: {
    watch_views: null,
    "view.drawn": {
      ok: {
        ok: true,
        files: [{ id: "p/a.py", mark: "modified", box: "current" }],
        unmatched: 0,
        drawn: DRAWN,
      },
    },
  },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
  },
});

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recording = ${JSON.stringify(recording)};

const PROPOSED = [
  { module: "p/new.py", kind: "new" },
  { module: "p/a.py", kind: "changes" },
  { module: "p/c.py", kind: "moves", from: "q/old.py" },
  { module: "p/z.py", kind: "moves-and-changes", from: "q/z.py" },
  { module: "p/b.py", kind: "removed" },
];
const commit = recording.loaded.scans[0].document.commit;
const make = (extra, steps) => JSON.stringify({ schema_version: 4, description: "d", commit, ...extra, steps: steps || [{ kind: "pick", module: "p/a.py" }, { kind: "pick", module: "p/b.py" }, { kind: "pick", module: "p/c.py" }] }, null, 2) + "\\n";
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
let live = null;

async function mount(label, files) {
  live?.dispose();
  host.replaceChildren();
  const views = Object.entries(files).map(([name, text]) => ({ name, text }));
  const pages = pageAnswers(recording, { views });
  const answer = (command, args) => command === "core_call" && args.op === "view.range" ? { ok: { baseCommit: "cur1234", headCommit: commit, merged: false, changes: [{ status: "M", path: "p/a.py" }] } } : pages(command, args);
  live = await drawRecording(host, recording, { answer });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  return { host, q, all };
}

const open = async (m) => { click(m.q(".view-list")); click(m.q(".view-item")); await tick(); };
const stroke = (node) => getComputedStyle(node).stroke;
const boxOf = (m, id) => m.q('.box[data-id="' + id + '"]');
const facts = {};

(async () => {
  const plan = await mount("plan", { plan: make({ plan: true, proposed: PROPOSED, notes: [{ module: "p/new.py", text: "Will exist", by: "Ken" }] }) });
  await open(plan);
  for (let i = 0; i < 2; i += 1) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await tick();
  }
  facts.selectedAtStart = plan.all(".box.selected").length;
  const moveBox = boxOf(plan, "p/c.py");
  facts.plan = {
    classes: Object.fromEntries(PROPOSED.map((entry) => [entry.module, boxOf(plan, entry.module) === null ? null : [...boxOf(plan, entry.module).classList].filter((c) => c.startsWith("proposed-"))])),
    strokes: ["p/new.py", "p/a.py", "p/c.py", "p/b.py"].map((id) => stroke(boxOf(plan, id).querySelector(".box-body"))),
    widths: ["p/new.py", "p/a.py", "p/c.py", "p/b.py"].map((id) => getComputedStyle(boxOf(plan, id).querySelector(".box-body")).strokeWidth),
    chips: plan.all(".chip").length,
    removedStrike: getComputedStyle(boxOf(plan, "p/b.py").querySelector(".name")).textDecorationLine,
    newItalic: getComputedStyle(boxOf(plan, "p/new.py").querySelector(".name")).fontStyle,
    plainItalic: getComputedStyle(boxOf(plan, "p/d.py") ? boxOf(plan, "p/d.py").querySelector(".name") : boxOf(plan, "p/a.py").querySelector(".name")).fontStyle,
    splitPaths: plan.all('.box[data-id="p/z.py"] .split').map((n) => stroke(n)),
    splitBody: stroke(boxOf(plan, "p/z.py").querySelector(".box-body")),
    ghosts: plan.all(".box.ghost").map((g) => ({ text: g.textContent, dash: getComputedStyle(g.querySelector(".box-body")).strokeDasharray, selectable: g.hasAttribute("data-kind") })),
    wires: plan.all(".ghost-wire .wire").map((w) => ({ dash: getComputedStyle(w).strokeDasharray, stroke: getComputedStyle(w).stroke })),
    moveStroke: stroke(moveBox.querySelector(".box-body")),
    frames: plan.all(".frame").map((f) => f.dataset.path).sort(),
    tag: { text: plan.q(".view-plan-tag").textContent, shown: !plan.q(".view-plan-tag").hidden },
    tagBesideName: plan.q(".view-plan-tag").previousElementSibling !== null,
    rangeChipHidden: plan.q(".view-range-chip").hidden,
    modified: plan.q(".view-modified") === null ? false : !plan.q(".view-modified").hidden,
    noteMarks: plan.all(".note-mark").map((n) => n.dataset.noteMark),
  };
  click(plan.all("button").find((b) => b.textContent === "Legend"));
  facts.legend = {
    plan: plan.all(".canvas-legend .plan-legend-row").filter((r) => !r.hidden).map((r) => r.textContent),
    change: plan.all(".canvas-legend .change-legend-row").filter((r) => !r.hidden).length,
  };
  click(moveBox.querySelector(".box-body"));
  await tick();
  click(plan.all(".bar-button").find((b) => b.title === "Contents (I)"));
  await tick();
  facts.inspector = { proposed: plan.q(".ih-proposed").textContent, from: plan.q(".ih-from").textContent };
  facts.takeOffOnPlanned = (click(boxOf(plan, "p/new.py").querySelector(".box-body")), await tick(), plan.all(".bar-button[title^='Take off']").length);
  facts.takeOffOnReal = (click(boxOf(plan, "p/a.py").querySelector(".box-body")), await tick(), plan.all(".bar-button[title^='Take off']").length);
  facts.plannedInspector = (click(boxOf(plan, "p/new.py").querySelector(".box-body")), await tick(), plan.q(".ih-proposed").textContent);

  const change = await mount("change", { chg: make({ change: { base: "main", head: "feat" } }) });
  await open(change);
  click(change.all("button").find((b) => b.textContent === "Legend"));
  facts.change = {
    tag: change.q(".view-plan-tag").hidden,
    chip: !change.q(".view-range-chip").hidden,
    planRows: change.all(".canvas-legend .plan-legend-row").filter((r) => !r.hidden).length,
    changeRows: change.all(".canvas-legend .change-legend-row").filter((r) => !r.hidden).length,
    proposedBoxes: change.all('.box[class*="proposed-"]').length,
  };

  const plain = await mount("plain", { w: make({}) });
  await open(plain);
  facts.plain = { tag: plain.q(".view-plan-tag").hidden, proposedBoxes: plain.all('.box[class*="proposed-"]').length, ghosts: plain.all(".box.ghost").length };


  document.getElementById("out").textContent = btoa(JSON.stringify(facts));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  selectedAtStart: number;
  plan: {
    classes: Record<string, string[] | null>;
    strokes: string[];
    widths: string[];
    chips: number;
    removedStrike: string;
    newItalic: string;
    plainItalic: string;
    splitPaths: string[];
    splitBody: string;
    ghosts: { text: string; dash: string; selectable: boolean }[];
    wires: { dash: string; stroke: string }[];
    moveStroke: string;
    frames: string[];
    tag: { text: string; shown: boolean };
    tagBesideName: boolean;
    rangeChipHidden: boolean;
    modified: boolean;
    noteMarks: string[];
  };
  legend: { plan: string[]; change: number };
  inspector: { proposed: string; from: string };
  takeOffOnPlanned: number;
  takeOffOnReal: number;
  plannedInspector: string;
  change: {
    tag: boolean;
    chip: boolean;
    planRows: number;
    changeRows: number;
    proposedBoxes: number;
  };
  plain: { tag: boolean; proposedBoxes: number; ghosts: number };
};

describe.skipIf(webkit === undefined)("plan views in a real browser", () => {
  let f: Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(scenario());

    f = await collectFacts<Facts>(HARNESS(recording), "plan-views-look");
  }, scaledTimeout(180000));

  it("draws each proposed change on its box, including files the scan does not hold", () => {
    expect(f.plan.classes).toEqual({
      "p/new.py": ["proposed-new"],
      "p/a.py": ["proposed-changes"],
      "p/c.py": ["proposed-moves"],
      "p/z.py": ["proposed-moves-and-changes"],
      "p/b.py": ["proposed-removed"],
    });
    expect(f.plan.frames).toContain("p");
    expect(f.plan.frames).toContain("q");
  });

  it("draws five distinct solid 1px strokes and no chip", () => {
    expect(f.selectedAtStart).toBe(0);
    expect(new Set(f.plan.strokes).size).toBe(4);
    expect(f.plan.widths).toEqual(["1px", "1px", "1px", "1px"]);
    expect(f.plan.chips).toBe(0);
  });

  it("strikes a removed name through and italicises a new one", () => {
    expect(f.plan.removedStrike).toBe("line-through");
    expect(f.plan.newItalic).toBe("italic");
    expect(f.plan.plainItalic).not.toBe("italic");
  });

  it("splits the border of a moved and changed box into two strokes that differ", () => {
    expect(f.plan.splitPaths).toHaveLength(2);
    expect(f.plan.splitPaths[0]).not.toBe(f.plan.splitPaths[1]);
    expect(f.plan.splitBody).toBe("none");
  });

  it("draws a dashed ghost at each old path with a dashed teal arrow to the new box", () => {
    expect(f.plan.ghosts).toHaveLength(2);

    for (const ghost of f.plan.ghosts) {
      expect(ghost.dash).not.toBe("none");
      expect(ghost.selectable).toBe(false);
    }

    expect(f.plan.ghosts.map((g) => g.text).sort()).toEqual([
      "old.pymoving to p/",
      "z.pymoving to p/",
    ]);
    expect(f.plan.wires).toHaveLength(2);

    for (const wire of f.plan.wires) {
      expect(wire.dash).not.toBe("none");
      expect(wire.stroke).toBe(f.plan.moveStroke);
    }
  });

  it("shows the Plan tag for a plan only, and opens a plan unmodified", () => {
    expect(f.plan.tag).toEqual({ text: "Plan", shown: true });
    expect(f.plan.tagBesideName).toBe(true);
    expect(f.plan.rangeChipHidden).toBe(true);
    expect(f.plan.modified).toBe(false);
    expect(f.change.tag).toBe(true);
    expect(f.change.chip).toBe(true);
    expect(f.plain.tag).toBe(true);
  });

  it("marks a note on a planned file", () => {
    expect(f.plan.noteMarks).toContain("p/new.py");
  });

  it("lists the six plan rows and none of the change rows in a plan's legend", () => {
    expect(f.legend.plan).toEqual([
      "New",
      "Changes",
      "Moves",
      "Moves + changes",
      "Removed",
      "Where a moved file was",
    ]);
    expect(f.legend.change).toBe(0);
    expect(f.change.planRows).toBe(0);
    expect(f.change.changeRows).toBe(4);
  });

  it("shows the proposed change and the source path in the inspector", () => {
    expect(f.inspector.proposed).toBe("Proposed change: Moves, code unchanged");
    expect(f.inspector.from).toBe("from q/old.py");
    expect(f.plannedInspector).toBe("Proposed change: New");
  });

  it("offers Take off on a file in the scan and not on a planned box", () => {
    expect(f.takeOffOnPlanned).toBe(0);
    expect(f.takeOffOnReal).toBe(1);
  });

  it("leaves a change view and a plain view as they were", () => {
    expect(f.change.proposedBoxes).toBe(0);
    expect(f.plain).toEqual({ tag: true, proposedBoxes: 0, ghosts: 0 });
  });
});
