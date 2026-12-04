import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { sensorProgram } from "../../../cli/test/support/index";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import {
  digestOf,
  type LookScenario,
  lookRoots,
  scanProgram,
} from "../look-root";

const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);
const BEFORE = ["app/hub.py", "lib/a.py", "lib/b.py", "lib/c.py", "lib/d.py"];
const AFTER = ["app/hub.py", "lib/a.py", "lib/b.py", "lib/c.py"];
const MANY = [
  "app/hub.py",
  ...Array.from(
    { length: 90 },
    (_, i) => `big/f${String(i).padStart(2, "0")}.py`,
  ),
];
const FEWER = MANY.slice(0, 40);

const EDGES = [
  ["app/hub.py", "lib/a.py", "A"],
  ["app/hub.py", "lib/b.py", "B"],
  ["lib/a.py", "lib/c.py", "C"],
];

const scanOf = (ids: string[]) => ({
  files: ids.map((path) => ({ path, hash: HASH })),
  modules: ids.map((id) => ({ id, kind: "module", members: [] })),
  edges: EDGES.filter(
    ([from, to]) => ids.includes(from) && ids.includes(to),
  ).map(([from, to, name]) => ({
    from,
    to,
    kind: "depends",
    line: 1,
    names: [name],
  })),
  foreign: [],
});

const cycle = {
  id: "cycle:a,c",
  kind: "cycle",
  severity: "warning",
  principle: "levelization",
  summary: "cycle of 2 modules",
  fix_pattern: "break-cycle",
  evidence: {
    modules: ["lib/a.py", "lib/c.py"],
    edges: [
      { from: "lib/a.py", to: "lib/c.py" },
      { from: "lib/c.py", to: "lib/a.py" },
    ],
  },
};
const style = {
  id: "style:b",
  kind: "style",
  severity: "warning",
  principle: "name-your-constants",
  summary: "magic numbers",
  evidence: { modules: ["lib/b.py"] },
};

const findingsDoc = (ids: string[], findings: unknown[]) => (commit: string) =>
  JSON.stringify({
    findings_version: 1,
    sensor: { name: "alpha", version: "1" },
    commit,
    modified: false,
    settings: {},
    inputs: Object.fromEntries(ids.map((id) => [id, HASH])),
    findings,
  });

const made = (ids: string[], findings: unknown[] = []): LookScenario => ({
  config:
    "sensors:\n  structure:\n    warnings:\n      complexity: false\n  alpha: {}\n",
  answers: { watch_responsibilities: null, watch_views: null },
  files: {
    ...Object.fromEntries(ids.map((id) => [id, TEXT])),
    ".recognizer/cache/findings/alpha.json": findingsDoc(ids, findings),
  },
  programs: {
    "recognizer-scan-typescript": scanProgram(scanOf(ids), ["python"]),
    "recognizer-sense-alpha": sensorProgram("alpha"),
  },
});

const SCENARIOS = (): Record<string, LookScenario> => ({
  before: made(BEFORE),
  after: made(AFTER),
  findingsBefore: made(BEFORE, [cycle, style]),
  findingsAfter: made(AFTER, [cycle, style]),
  findingsGone: made(AFTER, [style]),
  many: made(MANY),
  fewer: made(FEWER),
});

const HARNESS = (recordings: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { changeAnswers, changeWorld } from ${JSON.stringify(here("../test/look-change-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
import { BranchListing, HistoryLog, PullRequests } from "@recognizer/core";
const parseBranches = (text) => BranchListing.of(text).parsed();
const parseHistory = (text) => HistoryLog.of(text).parsed();
const parsePullRequests = (text) => PullRequests.of(JSON.parse(text)).parsed();
${FAKE_WORKER}
const recordings = ${JSON.stringify(recordings)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (rounds = 1) => { for (let i = 0; i < 6 * rounds; i++) { await frame(); } };
const click = (node) => (node || (() => { throw new Error("null click, facts so far " + Object.keys(window.__facts || {}).join(",")); })()).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const clickSel = (sel) => { const n = q(sel); if (!n) throw new Error("missing " + sel); click(n); };
const typeInto = (input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };
const host = document.createElement("div");
host.style.cssText = "width:1500px;height:800px;display:flex;flex-direction:column";
document.getElementById("content").append(host);
const q = (selector) => host.querySelector(selector);
const all = (selector) => [...host.querySelectorAll(selector)];

const make = (picks, name) => JSON.stringify({ schema_version: 4, description: "d", commit: recordings[name].loaded.scans[0].document.commit, steps: picks.map((module) => ({ kind: "pick", module })) }, null, 2) + "\\n";
const worldFor = (name, files = {}) => changeWorld({
  files: new Map(Object.entries(files)),
  present: reviveLoaded(recordings[name].loaded).repository,
  history: { branch: "main", ...parseHistory("") },
  branches: { defaultRef: "origin/main", total: 0, ...parseBranches("") },
  pullRequests: { status: "ok", detail: "", ...parsePullRequests("[]") },
});

async function start(name, world, carried) {
  host.replaceChildren();
  document.getElementById("footer").replaceChildren();
  const drawn = await drawRecording(host, recordings[name], { answer: changeAnswers(world, pageAnswers(recordings[name])), ...(carried ? { carried } : {}) });
  await tick();
  return drawn;
}

async function rebuild(from, name, world) {
  const carried = from.explorer().carry();
  from.dispose();
  const next = await start(name, world, carried);
  await tick();
  return next;
}

const published = (drawn) => {
  const sent = drawn.sent().filter((one) => one.command === "publish_window_state");
  return sent.length === 0 ? null : sent[sent.length - 1].args.state.inspector;
};

async function select(id) {
  const folder = id.slice(0, id.lastIndexOf("/"));
  if (!q('.tree .row[data-path="' + id + '"]')) {
    clickSel('.tree .row[data-path="' + folder + '"] .name');
    await tick();
  }
  if (!q('.box[data-id="' + id + '"] .box-body')) {
    clickSel('.tree .row[data-path="' + id + '"] .reye');
    await tick();
  }
  if (!q('.box[data-id="' + id + '"] .box-body')) throw new Error("facts " + Object.keys(window.__facts).join(",") + " boxes " + all(".box").map((b) => b.dataset.id).join(",") + " rows " + all(".tree .row").map((r) => r.dataset.path).join(","));
  clickSel('.box[data-id="' + id + '"] .box-body');
  await tick();
}

(async () => {
  const facts = {};
  window.__facts = facts;

  {
    const world = worldFor("before");
    const first = await start("before", world);
    const expandedRows = () => all('.tree .row[data-path^="lib/"]').length;
    const rowsBefore = expandedRows();
    clickSel('.tree .row[data-path="lib"] .name');
    await tick();
    const rowsOpen = expandedRows();
    typeInto(q(".find"), "a");
    click(all(".filters .toggle")[1]);
    await tick();
    const filterNow = { text: q(".find").value, pressed: all(".filters .toggle").map((b) => b.classList.contains("on") || b.getAttribute("aria-pressed") === "true") };
    await rebuild(first, "after", world);
    const filterAfter = { text: q(".find").value, pressed: all(".filters .toggle").map((b) => b.classList.contains("on") || b.getAttribute("aria-pressed") === "true") };
    clickSel(".filters .toggle:nth-of-type(2)");
    typeInto(q(".find"), "");
    await tick();
    facts.tree = { rowsBefore, rowsOpen, filterNow, filterAfter, rowsAfter: expandedRows() };
  }

  {
    const world = worldFor("before");
    const first = await start("before", world);
    await select("app/hub.py");
    clickSel('.selection-bar [aria-label^="Dependencies"]');
    await tick();
    const panels = () => all(".inspector-panel");
    click(panels()[0].querySelector('.row[data-id="lib/a.py"][data-follow="uses"]').parentElement.querySelector(".follow"));
    await tick();
    const snap = (drawn) => ({ open: q(".inspector-open") !== null, tab: all(".itabs button.on").map((b) => b.textContent), panels: panels().length, published: published(drawn) });
    facts.inspectorBefore = snap(first);
    const second = await rebuild(first, "after", world);
    facts.inspectorAfter = snap(second);
  }

  {
    const world = worldFor("before", { order: make(["app/hub.py", "lib/a.py"], "before") });
    const first = await start("before", world);
    clickSel(".view-list");
    click(all(".view-item")[0]);
    await tick();
    await select("app/hub.py");
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true, cancelable: true }));
    await tick();
    const field = () => q(".note-bubble textarea");
    typeInto(field(), "half a thought");
    await tick();
    facts.noteBefore = { open: all(".note-layer:not([hidden]) .note-bubble").length, text: field() === null ? null : field().value };
    await rebuild(first, "after", world);
    facts.noteAfter = { open: all(".note-layer:not([hidden]) .note-bubble").length, text: field() === null ? null : field().value, notes: JSON.parse(world.files.get("order")).notes ?? null };
  }

  {
    const run = async (afterName) => {
      const world = worldFor("findingsBefore", { order: make(["app/hub.py", "lib/a.py", "lib/c.py", "lib/b.py"], "findingsBefore") });
      const first = await start("findingsBefore", world);
      clickSel(".view-list");
      click(all(".view-item")[0]);
      await tick();
      clickSel(".rail-findings");
      await tick();
      click(all(".finding-group-head")[0]);
      await tick();
      clickSel(".findings-scope-canvas");
      await tick();
      clickSel(".finding-card-head");
      await tick();
      const snap = () => ({ groups: all(".finding-group.open").length, scoped: q(".findings-scope-canvas") && q(".findings-scope-canvas").getAttribute("aria-pressed"), focused: all(".finding-card.open").map((n) => n.dataset.id) });
      const beforeSnap = snap();
      await rebuild(first, afterName, world);
      return { before: beforeSnap, after: snap() };
    };
    facts.findings = await run("findingsAfter");
    facts.findingsGone = await run("findingsGone");
  }

  {
    const world = worldFor("before");
    const first = await start("before", world);
    clickSel(".rail-scan");
    await tick();
    clickSel(".scan-run-mode-full");
    await tick();
    const pressed = () => q(".scan-run-mode-full") && q(".scan-run-mode-full").getAttribute("aria-pressed");
    const beforePressed = pressed();
    await rebuild(first, "after", world);
    clickSel(".rail-scan");
    await tick();
    facts.scanMode = { before: beforePressed, after: pressed(), panelOpen: q(".scan-panel") !== null };
  }

  {
    const world = worldFor("before");
    const first = await start("before", world);
    clickSel(".rail-commits");
    await tick(2);
    const tabNamed = (name) => all(".commits-tab").find((t) => t.textContent === name);
    click(tabNamed("Pull requests"));
    await tick(2);
    clickSel(".commits-hide");
    await tick();
    const snap = () => ({ tab: all(".commits-tab.on, .commits-tab[aria-selected='true']").map((t) => t.textContent), hide: q(".commits-hide") && q(".commits-hide").getAttribute("aria-checked") });
    facts.commitsBefore = snap();
    await rebuild(first, "after", world);
    await tick(2);
    facts.commitsAfter = snap();
  }

  {
    const run = async (afterName) => {
      const world = worldFor("many");
      const first = await start("many", world);
      clickSel('.tree .row[data-path="big"] .name');
      await tick();
      const rows = q(".tree .rows");
      rows.scrollTop = 300;
      await tick();
      const beforeTop = rows.scrollTop;
      await rebuild(first, afterName, world);
      const next = q(".tree .rows");
      return { before: beforeTop, after: next.scrollTop, max: next.scrollHeight - next.clientHeight };
    };
    facts.scrollKept = await run("many");
    facts.scrollClamped = await run("fewer");
  }

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "an explorer rebuilt from a carried one",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const recordings = await lookRoots(SCENARIOS());
      const plain = Object.fromEntries(
        Object.entries(recordings).map(
          ([name, { produced: _produced, ...rest }]) => [name, rest],
        ),
      );

      f = await collectFacts<Facts>(HARNESS(plain), "explorer-rebuild");
    }, scaledTimeout(180000));

    it("keeps the expanded folders and the tree filter", () => {
      expect(f.tree.rowsOpen).toBeGreaterThan(f.tree.rowsBefore);
      expect(f.tree.filterNow.text).toBe("a");
      expect(f.tree.filterAfter).toEqual(f.tree.filterNow);
      expect(f.tree.rowsAfter).toBe(f.tree.rowsOpen - 1);
    });

    it("keeps the inspector, its tab and its trail", () => {
      expect(f.inspectorBefore.open).toBe(true);
      expect(f.inspectorBefore.panels).toBeGreaterThan(1);
      expect(f.inspectorAfter.open).toBe(true);
      expect(f.inspectorAfter.tab).toEqual(f.inspectorBefore.tab);
      expect(f.inspectorAfter.panels).toBe(f.inspectorBefore.panels);
      expect(f.inspectorBefore.published.open).toBe(true);
      expect(f.inspectorAfter.published).toEqual(f.inspectorBefore.published);
    });

    it("keeps an open note bubble and its unsaved text", () => {
      expect(f.noteBefore).toEqual({ open: 1, text: "half a thought" });
      expect(f.noteAfter.open).toBe(1);
      expect(f.noteAfter.text).toBe("half a thought");
      expect(f.noteAfter.notes).toBeNull();
    });

    it("keeps the findings panel state", () => {
      expect(f.findings.before.groups).toBe(1);
      expect(f.findings.before.scoped).toBe("true");
      expect(f.findings.before.focused).toHaveLength(1);
      expect(f.findings.after).toEqual(f.findings.before);
      expect(f.findingsGone.before.focused).toHaveLength(1);
      expect(f.findingsGone.after.focused).not.toContain(
        f.findingsGone.before.focused[0],
      );
    });

    it("keeps the scan results mode and the commits tab and filter", () => {
      expect(f.scanMode.before).toBe("true");
      expect(f.scanMode.after).toBe("true");
      expect(f.commitsBefore.hide).toBe("false");
      expect(f.commitsAfter).toEqual(f.commitsBefore);
    });

    it("restores a scrolled panel's offset after a rebuild, clamped to the new content", () => {
      expect(f.scrollKept.before).toBeGreaterThan(0);
      expect(f.scrollKept.after).toBe(f.scrollKept.before);
      expect(f.scrollClamped.after).toBeGreaterThan(0);
      expect(f.scrollClamped.after).toBeLessThanOrEqual(f.scrollClamped.max);
    });
  },
);
