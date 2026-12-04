import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const ID = "p/a.py";
const OTHER = "p/b.py";
const selection = {
  extensions: [".py"],
  skip_directory_names: [],
  skip_directory_prefixes: [],
  skip_directory_suffixes: [],
  skip_directories_containing: [],
  skip_file_globs: [],
};
const method = (name: string, line: number, end_line: number) => ({
  name,
  line,
  end_line,
  params: [],
  private: false,
});
const order = {
  name: "Order",
  exported: true,
  kind: "class",
  line: 1,
  methods: [method("total", 2, 3), method("apply", 5, 6)],
};
const helper = {
  name: "helper",
  exported: true,
  kind: "function",
  line: 9,
  end_line: 10,
};
const fresh = {
  name: "fresh",
  exported: true,
  kind: "function",
  line: 13,
  end_line: 14,
};

const HEAD_TEXT = [
  "class Order:",
  "    def total(self):",
  "        return 10",
  "",
  "    def apply(self):",
  "        return 2",
  "",
  "",
  "def helper():",
  "    return 3",
  "",
  "",
  "def fresh():",
  "    return 5",
].join("\n");
const BASE_TEXT = HEAD_TEXT.replace("return 10", "return 1").replace(
  "def fresh():\n    return 5",
  "def gone():\n    return 4",
);
const OTHER_TEXT = "X = 1\n";

const scanOf = (modules: Record<string, unknown>[]) => ({
  selection,
  files: [
    { path: ID, hash: digestOf(HEAD_TEXT) },
    { path: OTHER, hash: digestOf(OTHER_TEXT) },
  ],
  modules,
  edges: [{ from: ID, to: OTHER, kind: "depends", line: 1, names: ["f"] }],
  foreign: [],
});

const withMembers = (members: unknown[], other: unknown[] = []) =>
  scanOf([
    { id: ID, kind: "module", members },
    { id: OTHER, kind: "module", members: other },
  ]);

const scenario = (document: ReturnType<typeof scanOf>) => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: { [ID]: HEAD_TEXT, [OTHER]: OTHER_TEXT },
  programs: { "recognizer-scan-typescript": scanProgram(document, ["python"]) },
});

const module = (id: string, members: unknown[]) => ({
  id,
  kind: "module",
  language: "python",
  members,
});

const BASE_MODULES = [
  module(ID, [order, helper, { ...fresh, name: "gone" }]),
  module(OTHER, []),
];

const HARNESS = (recordings: Record<string, unknown>) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { fakeViews } from ${JSON.stringify(here("../test/unit/views-fake.ts"))};
import { repositoryOfDocuments, wireScanOf } from ${JSON.stringify(here("../test/scan-documents.ts"))};
import { RepositoryWire } from "@recognizer/core";
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recordings = ${JSON.stringify(recordings)};
const BASE_MODULES = ${JSON.stringify(BASE_MODULES)};
const ID = ${JSON.stringify(ID)};
const order = ${JSON.stringify(order)};
const helper = ${JSON.stringify(helper)};
const fresh = ${JSON.stringify(fresh)};
const gone = { ...fresh, name: "gone" };
const BASE_TEXT = ${JSON.stringify(BASE_TEXT)};
const HEAD_TEXT = ${JSON.stringify(HEAD_TEXT)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (n = 1) => { for (let i = 0; i < 6 * n; i++) { await frame(); } };
const click = (node, what = "node") => { if (!node) throw new Error("missing " + what); return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const host = document.getElementById("content");
const envelope = (modules, edges) => ({ ...recordings.main.loaded.scans[0].document, modules, ...(edges ? { edges } : {}) });
const documentsOf = (recording) => recording.loaded.scans.map(({ file, language, document }) => ({ file, language, document }));

async function mount(recordingName, files, seed) {
  host.replaceChildren();
  const recording = recordings[recordingName];
  const commit = recording.loaded.scans[0].document.commit;
  const make = (extra) => JSON.stringify({ schema_version: 4, description: "d", commit, ...extra, steps: [{ kind: "pick", module: ID }] }, null, 2) + "\\n";
  const fake = fakeViews({});
  fake.present = repositoryOfDocuments(documentsOf(recording));
  const extra = seed ? seed(fake, commit) : {};
  const views = Object.entries(files(make)).map(([name, text]) => ({ name, text }));
  const pages = pageAnswers(recording, { views });
  const answer = (command, args) => {
    if (command !== "core_call") return pages(command, args);
    const request = args.args || {};
    if (args.op === "view.range") return { ok: fake.ranges.get(request.base + ".." + request.head) ?? null };
    if (args.op === "view.drawn") return fake.drawn(request.base, request.head).then((r) => ({ ok: r.ok ? { ok: true, ...r.value, drawn: RepositoryWire.of(r.value.drawn) } : { ok: false, reason: r.reason } }));
    if (args.op === "view.members") return fake.rangeMembers(request.base, request.head).then((r) => ({ ok: r.ok ? { ok: true, baseScans: extra.baseDocs.map(wireScanOf), headScans: extra.headDocs.map(wireScanOf), files: r.value.files.map((f) => ({ path: f.path, basePath: f.base_path ?? f.path, baseText: f.base_text, headText: f.head_text })), marks: [...r.value.marks].map(([id, byName]) => [id, byName === null ? null : [...byName]]) } : { ok: false, reason: r.reason } }));
    if (args.op === "view.classify") return fake.classificationOf(request.marked, request.changes).then((value) => ({ ok: value }));
    return pages(command, args);
  };
  const drawn = await drawRecording(host, recording, { answer });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  return { host, q, all, fake, drawn, commit };
}

async function inspect(m, id = ID) {
  click(m.q(".view-list"), "view list");
  click(m.q(".view-item"), "view item");
  await tick(5);
  await tick(2);
  click(m.q('.box[data-id="' + id + '"] .box-body'), "box " + id);
  await tick();
  click(m.all(".bar-button").find((b) => b.title === "Contents (I)"), "contents");
  await tick(2);
}

function describeBands(m) {
  return m.all(".member-band").map((band) => ({
    title: band.title,
    svgs: band.querySelectorAll("svg").length,
    background: getComputedStyle(band).backgroundColor,
  }));
}

const facts = {};

(async () => {
  const planProposed = [
    { module: ID, member: "Order.total", kind: "changes" },
    { module: ID, member: "Order.apply", kind: "removed" },
    { module: ID, member: "Order.discount", kind: "new" },
    { module: ID, member: "round_money", kind: "new" },
  ];
  const plan = await mount("main", (make) => ({ plan: make({ plan: true, proposed: planProposed }) }));
  await inspect(plan);
  const struck = plan.all(".card-member.removed");
  const planned = plan.all(".card-member.planned");
  const plannedCard = plan.all(".card.planned");
  facts.plan = {
    bands: describeBands(plan),
    removedStrike: struck.map((row) => getComputedStyle(row.querySelector(".card-code")).textDecorationLine),
    plannedItalic: planned.map((row) => getComputedStyle(row.querySelector(".card-code")).fontStyle),
    plannedLine: planned.map((row) => row.querySelector(".card-line").textContent),
    plannedCardKind: plannedCard.map((card) => card.querySelector(".card-kind").textContent),
    plannedCardLine: plannedCard.map((card) => card.querySelector(".card-line") === null ? "" : card.querySelector(".card-line").textContent),
    canvasMarks: plan.all(".canvas .member-band, .box .member-band, .box [class*='member']").length,
    boxText: plan.q('.box[data-id="' + ID + '"]').textContent,
    noteRows: plan.all(".inspector .note, .inspector-row.note").length,
  };
  click(plan.all("button").find((b) => b.textContent === "Legend"), "legend");
  facts.planLegend = plan.all(".canvas-legend .member-legend-row").filter((r) => !r.hidden).map((r) => ({ text: r.textContent, svg: r.querySelectorAll("svg").length }));
  facts.planLegendHeading = plan.all(".canvas-legend h4").filter((h) => !h.hidden).map((h) => h.textContent);
  plan.drawn.dispose();

  const changeFiles = (make) => ({ chg: make({ change: { base: "main", head: "feat" } }) });
  const modified = (commit, headCommit = commit) => ({ baseCommit: commit, headCommit, merged: false, changes: [{ status: "M", path: ID }] });
  const seedRange = (baseDoc, range, files, headDoc) => (fake, commit) => {
    fake.ranges.set("main..feat", range(commit));
    fake.members.set("main..feat", { baseScans: repositoryOfDocuments([{ language: "unknown", document: baseDoc }]), headScans: repositoryOfDocuments([{ language: "unknown", document: headDoc }]), files });
    return { baseDocs: [{ file: "scan.json", language: "unknown", document: baseDoc }], headDocs: [{ file: "scan.json", language: "unknown", document: headDoc }] };
  };

  const headMain = recordings.main.loaded.scans[0].document;
  const change = await mount("main", changeFiles, seedRange(envelope(BASE_MODULES), modified, [{ path: ID, base_text: BASE_TEXT, head_text: HEAD_TEXT }], headMain));
  await inspect(change);
  await tick(2);
  facts.change = {
    bands: describeBands(change),
    removedStrike: change.all(".card.removed").map((row) => getComputedStyle(row.querySelector(".card-code")).textDecorationLine),
    canvasMarks: change.all(".box .member-band").length,
    calls: change.fake.memberCalls,
  };
  click(change.all("button").find((b) => b.textContent === "Legend"), "legend");
  facts.changeLegend = change.all(".canvas-legend .member-legend-row").filter((r) => !r.hidden).map((r) => r.textContent);
  change.drawn.dispose();

  const OLD_ID = "p/old.py";
  const renamedBase = envelope([{ id: OLD_ID, kind: "module", language: "python", members: [order, helper, gone] }, { id: "p/b.py", kind: "module", language: "python", members: [] }], [{ from: OLD_ID, to: "p/b.py", kind: "depends", line: 1, names: ["f"] }]);
  const renamed = await mount("main", changeFiles, seedRange(renamedBase, (commit) => ({ baseCommit: commit, headCommit: commit, merged: false, changes: [{ status: "R", path: ID, from: OLD_ID }] }), [{ path: ID, base_path: OLD_ID, base_text: BASE_TEXT, head_text: HEAD_TEXT }], headMain));
  await inspect(renamed);
  await tick(2);
  facts.renamed = {
    bands: describeBands(renamed).map((band) => band.title),
    rows: renamed.all(".card-code").map((node) => node.textContent),
  };
  renamed.drawn.dispose();

  const apart = await mount("apart", changeFiles, seedRange(envelope(BASE_MODULES), (commit) => modified(commit, "feat5678"), [{ path: ID, base_text: BASE_TEXT, head_text: HEAD_TEXT }], headMain));
  await inspect(apart);
  await tick(2);
  facts.apart = {
    bands: describeBands(apart).map((band) => band.title),
    rows: apart.all(".card-code").map((node) => node.textContent),
  };
  apart.drawn.dispose();

  const unknown = await mount("main", changeFiles, (fake, commit) => {
    fake.ranges.set("main..feat", modified(commit));
    fake.reasons.set("main..feat", "config is broken");
    return {};
  });
  await inspect(unknown);
  await tick(2);
  facts.unknown = {
    bands: describeBands(unknown).length,
    notes: unknown.all(".inspector *").filter((n) => n.children.length === 0 && /Member marks/.test(n.textContent)).map((n) => n.textContent),
    calls: unknown.fake.memberCalls,
  };
  unknown.drawn.dispose();

  const bothHead = recordings.both.loaded.scans[0].document;
  const whole = await mount("both", changeFiles, seedRange(envelope(BASE_MODULES), (commit) => ({ baseCommit: commit, headCommit: commit, merged: false, changes: [{ status: "M", path: ID }, { status: "A", path: "p/b.py" }] }), [{ path: ID, base_text: BASE_TEXT, head_text: HEAD_TEXT }], bothHead));
  const wholeState = () => ({ cards: whole.all(".inspector-panel .card").length, tinted: whole.all(".inspector-panel .card.whole-new").length, bands: whole.all(".inspector-panel .member-band").length, borders: [...new Set(whole.all(".inspector-panel .card").map((c) => getComputedStyle(c).borderLeftColor))] });
  await inspect(whole, "p/b.py");
  await tick(2);
  facts.wholeNew = wholeState();
  click(whole.q('.box[data-id="' + ID + '"] .box-body'), "box a");
  await tick(2);
  facts.wholeModified = wholeState();
  whole.drawn.dispose();

  document.getElementById("out").textContent = btoa(JSON.stringify(facts));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Band = { title: string; svgs: number; background: string };

type Facts = {
  plan: {
    bands: Band[];
    removedStrike: string[];
    plannedItalic: string[];
    plannedLine: string[];
    plannedCardKind: string[];
    plannedCardLine: string[];
    canvasMarks: number;
    boxText: string;
  };
  planLegend: { text: string; svg: number }[];
  planLegendHeading: string[];
  change: {
    bands: Band[];
    removedStrike: string[];
    canvasMarks: number;
    calls: string[];
  };
  changeLegend: string[];
  apart: { bands: string[]; rows: string[] };
  renamed: { bands: string[]; rows: string[] };
  unknown: { bands: number; notes: string[]; calls: string[] };
  wholeNew: WholeFacts;
  wholeModified: WholeFacts;
};

type WholeFacts = {
  cards: number;
  tinted: number;
  bands: number;
  borders: string[];
};

describe.skipIf(webkit === undefined)("member marks in a real browser", () => {
  let f: Facts;

  beforeAll(async () => {
    const recorded = async (document: ReturnType<typeof scanOf>) => {
      const { produced: _produced, ...recording } = await lookRoot(
        scenario(document),
      );

      return recording;
    };
    const bothDocument = scanOf([
      { id: ID, kind: "module", members: [order, helper, fresh] },
      { id: OTHER, kind: "module", members: [order, helper] },
    ]);

    f = await collectFacts<Facts>(
      HARNESS({
        main: await recorded(withMembers([order, helper, fresh])),
        apart: await recorded(withMembers([order, helper])),
        both: await recorded(bothDocument),
      }),
      "member-marks-look",
    );
  }, scaledTimeout(180000));

  it("draws a band with an svg and a kind title on each marked plan row, coloured per kind", () => {
    const titles = f.plan.bands.map((band) => band.title).sort();

    expect(titles).toEqual(["changes", "new", "new", "removed"]);

    for (const band of f.plan.bands) {
      expect(band.svgs).toBe(1);
    }

    const byTitle = (title: string) =>
      f.plan.bands.filter((band) => band.title === title)[0]?.background;

    expect(
      new Set([byTitle("changes"), byTitle("new"), byTitle("removed")]).size,
    ).toBe(3);
  });

  it("strikes a removed row, and italicises a planned one with no line number", () => {
    expect(f.plan.removedStrike).toEqual(["line-through"]);
    expect(f.plan.plannedItalic).toEqual(["italic"]);
    expect(f.plan.plannedLine).toEqual([""]);
    expect(f.plan.plannedCardKind).toEqual(["Member"]);
    expect(f.plan.plannedCardLine).toEqual([""]);
  });

  it("draws no member mark or count on the canvas", () => {
    expect(f.plan.canvasMarks).toBe(0);
    expect(f.change.canvasMarks).toBe(0);
    expect(f.plan.boxText).not.toMatch(/member/i);
  });

  it("marks a change view from its git range: added, modified and removed", () => {
    expect(f.change.bands.map((band) => band.title).sort()).toEqual([
      "added",
      "modified",
      "removed",
    ]);
    expect(f.change.removedStrike).toEqual(["line-through"]);
    expect(f.change.calls).toEqual(["main..feat"]);
  });

  it("marks and draws the head's members when the checkout is on another commit", () => {
    expect([...f.apart.bands].sort()).toEqual(["added", "modified", "removed"]);
    expect(f.apart.rows.some((row) => row.includes("fresh"))).toBe(true);
  });

  it("marks the changed members of a renamed-and-edited file against its old path", () => {
    expect([...f.renamed.bands].sort()).toEqual([
      "added",
      "modified",
      "removed",
    ]);
    expect(f.renamed.rows.some((row) => row.includes("fresh"))).toBe(true);
  });

  it("says marks could not be read, and draws none, when the range's members are unknown", () => {
    expect(f.unknown.calls).toEqual(["main..feat"]);
    expect(f.unknown.bands).toBe(0);
    expect(f.unknown.notes).toEqual([
      "Member marks could not be read for this range: config is broken",
    ]);
  });

  it("tints every card of a wholly added module and none of a modified one", () => {
    expect(f.wholeNew.cards).toBeGreaterThan(0);
    expect(f.wholeNew.tinted).toBe(f.wholeNew.cards);
    expect(f.wholeNew.bands).toBe(0);
    expect(f.wholeNew.borders).toHaveLength(1);
    expect(f.wholeModified.cards).toBeGreaterThan(0);
    expect(f.wholeModified.tinted).toBe(0);
    expect(f.wholeModified.borders).not.toContain(f.wholeNew.borders[0]);
  });

  it("lists the three member icons under the module kinds in both legends", () => {
    expect(f.planLegend.map((row) => row.text)).toEqual([
      "New",
      "Changes",
      "Removed",
    ]);
    expect(f.planLegend.every((row) => row.svg === 1)).toBe(true);
    expect(f.planLegendHeading).toContain("Members, in the inspector");
    expect(f.changeLegend).toEqual(["Added", "Modified", "Removed"]);
  });
});
