import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const IDS = ["p/a.py", "p/b.py", "p/c.py", "p/d.py"];
const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);

const SELECTION = {
  extensions: [".py"],
  skip_directory_names: [],
  skip_directory_prefixes: [],
  skip_directory_suffixes: [],
  skip_directories_containing: [],
  skip_file_globs: [],
  input_file_globs: [],
};

const SCAN = {
  selection: SELECTION,
  files: IDS.map((path) => ({ path, hash: HASH })),
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
  edges: [
    { from: "p/a.py", to: "p/b.py", kind: "depends", line: 1, names: ["f"] },
  ],
  foreign: [],
};

const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null, watch_responsibilities: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
  },
});

const HARNESS = (recording: unknown) => `
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { changeAnswers, changeWorld } from ${JSON.stringify(here("../test/look-change-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
import { BranchListing, CommitMessage, HistoryLog, PullRequests } from "@recognizer/core";
const parseBranchTip = (text) => CommitMessage.of(text).tip();
const parseBranches = (text) => BranchListing.of(text).parsed();
const parseCommitDetail = (text) => CommitMessage.of(text).detail();
const parseHistory = (text) => HistoryLog.of(text).parsed();
const parsePullDetail = (reply) => PullRequests.ofReply({ status: reply.status, document: JSON.parse(reply.text) }).detail();
const parsePullRequests = (text) => PullRequests.of(JSON.parse(text)).parsed();
${FAKE_WORKER}
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const recording = ${JSON.stringify(recording)};

const sha = (c) => c.repeat(40);
const RS = String.fromCharCode(30);
const US = String.fromCharCode(31);
const record = (c, parent, subject, deco, files, author = "Ken") => RS + [sha(c), c.repeat(7), parent === null ? "" : sha(parent), author, "1700000000", subject, deco].join(US) + "\\n\\n" + files.map((f) => f + "\\n").join("");
const HISTORY = record("a", "b", "Newest", "HEAD -> main, origin/main", ["M\\tp/a.py"]) + record("b", "c", "Middle", "", ["A\\tp/b.py"]) + record("c", "d", "Older", "", ["M\\tp/c.py"]) + record("d", "e", "Oldest", "tag: v0.1.0", ["D\\tp/d.py"]) + record("e", null, "Root", "", ["A\\tp/a.py"]);
const SEVERAL = record("a", "b", "Newest", "HEAD -> main", ["M\\tp/a.py"]) + record("b", "c", "Middle", "", ["A\\tp/b.py"], "Ana") + record("c", "d", "Older", "", ["M\\tp/c.py"]) + record("d", "e", "Oldest", "", ["D\\tp/d.py"]) + record("e", null, "Root", "", ["A\\tp/a.py"]);
const BRANCHES = ["main", "feature/x"].map((name, i) => [name, String(i).repeat(7), "Ken", "1699000000"].join(US) + "\\n").join("");
const PRS = JSON.stringify([{ number: 9, title: "Gift cards", headRefName: "feature/x", headRefOid: sha("f"), author: { login: "lc" }, updatedAt: "2026-11-10T10:00:00Z", isDraft: false, statusCheckRollup: [] }]);
const ch = (status, path) => ({ status, path });
const refFacts = (ref, mergeBase, changes) => ({ ref, mergeBase, behind: 1, ahead: 2, changes });
const EPOCH = 1794933540;
const detail = (message) => "Ken" + US + EPOCH + US + message;
const DETAILS = {
  ["commit:" + sha("b")]: { commit: parseCommitDetail(detail("Add the middle thing\\n\\nFirst paragraph\\nwraps here.\\n\\nSecond.")), tip: null, pull: null, defaultRef: null },
  ["branch:feature/x"]: { commit: null, tip: parseBranchTip(detail("tip subject\\n")), pull: { status: "ok", detail: "", pull: parsePullDetail({ status: "ok", text: JSON.stringify([{ number: 1026, title: "feat(app): show length", isDraft: false, author: { login: "ken" }, statusCheckRollup: [] }]) }) }, defaultRef: "origin/main" },
  ["pr:9"]: { commit: null, tip: null, pull: { status: "ok", detail: "", pull: parsePullDetail({ status: "ok", text: JSON.stringify({ number: 9, title: "Gift cards", body: "<!-- lc:item=REC-9 -->\\n<!-- lc:body -->\\n\\nGift cards\\n\\nPara one\\nwraps.\\n\\nMore.", state: "OPEN", isDraft: false, author: { login: "lc" }, statusCheckRollup: [{ status: "IN_PROGRESS" }] }) }) }, defaultRef: "origin/main" },
};
const commit = recording.loaded.scans[0].document.commit;
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (rounds = 1) => { for (let i = 0; i < 6 * rounds; i++) { await frame(); } };
let step = "";
const until = async (find) => { for (let i = 0; i < 300; i++) { const found = find(); if (found) { return found; } await frame(); } throw new Error("never appeared at " + step); };
const click = (node) => { if (!node) throw new Error("click on nothing at " + step); node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const typeInto = (node, value) => { node.value = value; node.dispatchEvent(new Event("input", { bubbles: true })); };
const make = (extra) => JSON.stringify({ schema_version: 4, description: "d", commit, steps: [{ kind: "pick", module: "p/a.py" }], ...extra }, null, 2) + "\\n";
const rangeFor = () => ({ baseCommit: "ba5e999", headCommit: "feed012", merged: false, changes: [{ status: "M", path: "p/a.py" }, { status: "A", path: "p/b.py" }] });
const host = document.getElementById("content");
let live = null;

async function mount(options = {}, hold) {
  live?.dispose();
  host.replaceChildren();
  document.getElementById("footer").replaceChildren();
  const world = changeWorld({
    files: new Map(Object.entries(options.files || {})),
    present: reviveLoaded(recording.loaded).repository,
    history: { branch: "main", ...parseHistory(options.history || HISTORY) },
    branches: { defaultRef: "origin/main", total: 2, ...parseBranches(BRANCHES) },
    pullRequests: { status: "ok", detail: "", ...parsePullRequests(PRS) },
    facts: new Map([refFacts("main", sha("a"), []), refFacts("feature/x", sha("c"), [ch("M", "p/a.py"), ch("A", "p/b.py")]), refFacts(sha("f"), sha("b"), [ch("M", "p/a.py"), ch("A", "p/b.py")])].map((one) => [one.ref, one])),
    details: new Map(Object.entries(options.details === undefined ? DETAILS : options.details)),
  });
  for (const key of ["c..b", "d..a", "d..a", "c..feature/x", "b..f"]) {
    const [base, head] = key.split("..");
    world.ranges.set((base.length === 1 ? sha(base) : base) + ".." + (head.length === 1 ? sha(head) : head), rangeFor());
  }
  live = await drawRecording(host, recording, { answer: changeAnswers(world, pageAnswers(recording)), hold });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  return { host, world, q, all, calls: world.detailCalls };
}

const rowFor = (m, text) => m.all(".commits-row").find((r) => r.textContent.includes(text));
const tabNamed = (m, name) => m.all(".commits-tab").find((t) => t.textContent === name);
const openPanel = async (m) => { step = "panel"; click(m.q(".rail-commits")); await until(() => m.all(".commits-row").length > 0); };
const pickRow = async (m, text, tab) => { step = "pick " + text; if (tab) { click(tabNamed(m, tab)); await until(() => rowFor(m, text)); } click(rowFor(m, text)); await until(() => m.q(".view-range-chip")); await tick(2); };
const heading = (m) => { const title = m.q(".view-heading-title"); return { present: title !== null, title: title === null ? null : title.textContent, lines: m.all(".view-heading-description tspan").map((n) => n.textContent) }; };
const bar = (m) => { const text = m.q(".view-name-text"); const chip = m.q(".view-range-chip"); return { present: text !== null && chip !== null, name: text.textContent, nameTitle: text.title, chip: chip.textContent, chipTitle: chip.title }; };
const dialog = (m) => { const confirm = m.q(".view-confirm"); return { present: confirm !== null, name: m.q(".view-field-name").value, title: m.q(".view-field-title").value, description: m.q(".view-field-description").value, disabled: confirm.disabled, problem: m.q(".view-problem").textContent }; };
const out = { errors: [] };
window.addEventListener("error", (e) => out.errors.push(e.message));
window.addEventListener("unhandledrejection", (e) => out.errors.push(String(e.reason && e.reason.stack || e.reason)));

(async () => {
  const c = await mount({ files: { taken: make({}) } });
  await openPanel(c);
  await pickRow(c, "Middle");
  out.commit = { bar: bar(c), heading: heading(c) };
  step = "save"; click(c.q(".view-save"));
  await tick();
  out.commitDialog = dialog(c);
  typeInto(c.q(".view-field-name"), "taken");
  out.commitTaken = dialog(c);

  const b = await mount({ details: {} });
  await openPanel(b);
  await pickRow(b, "Middle");
  out.nothing = { bar: bar(b), heading: heading(b), calls: b.calls };

  const n = await mount({ details: { ["commit:" + sha("b")]: { commit: parseCommitDetail(detail("Bare subject\\n")), tip: null, pull: null, defaultRef: null } } });
  await openPanel(n);
  await pickRow(n, "Middle");
  click(n.q(".view-save"));
  await tick();
  out.bodyless = { heading: heading(n), dialog: dialog(n) };

  let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  const g = await mount({}, (command, args) => command === "core_call" && args.op === "history.detail" ? gate : undefined);
  await openPanel(g);
  await pickRow(g, "Middle");
  click(g.q(".view-save"));
  await tick();
  out.heldBefore = dialog(g);
  typeInto(g.q(".view-field-description"), "typed by hand");
  typeInto(g.q(".view-field-title"), "my title");
  release();
  await tick(4);
  out.heldAfter = { dialog: dialog(g), bar: bar(g) };

  const r = await mount();
  await openPanel(r);
  await pickRow(r, "Gift cards", "Pull requests");
  out.pull = { bar: bar(r), heading: heading(r), calls: r.calls };

  const t = await mount();
  await openPanel(t);
  await pickRow(t, "feature/x", "Branches");
  out.branch = { bar: bar(t), heading: heading(t), calls: t.calls };
  click(t.q(".view-save"));
  await tick();
  out.branchDialog = dialog(t);

  const rangeOf = async (history) => {
    const m = await mount({ history });
    await openPanel(m);
    click(m.q(".commits-mode-range"));
    await tick();
    click(rowFor(m, "Newest"));
    click(rowFor(m, "Older"));
    await tick(4);
    return { bar: bar(m), heading: heading(m), calls: m.calls };
  };
  out.rangeOne = await rangeOf(HISTORY);
  out.rangeSeveral = await rangeOf(SEVERAL);

  const openSaved = async (name, change, extra = {}) => {
    const m = await mount({ files: { [name]: make({ title: "Saved title", description: "Saved description", change, ...extra }) } });
    await tick(2);
    step = "list " + name; click(m.q(".view-list"));
    await tick();
    click(m.all(".view-item").find((item) => item.querySelector(".view-item-name").textContent === name));
    await tick(4);
    return { bar: bar(m), heading: heading(m), calls: m.calls };
  };
  out.savedCommit = await openSaved("saved-commit", { base: sha("c"), head: sha("b"), name: "commit bbbbbbb" });
  out.savedBranch = await openSaved("saved-branch", { base: sha("c"), head: "feature/x", name: "branch feature/x" });
  out.savedPull = await openSaved("saved-pull", { base: sha("b"), head: sha("f"), name: "pull request #9" });
  out.savedRange = await openSaved("saved-range", { base: sha("d"), head: sha("a"), name: "ccccccc to aaaaaaa" });

  live.dispose();
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Bar = {
  present: boolean;
  name: string;
  nameTitle: string;
  chip: string;
  chipTitle: string;
};
type Heading = { present: boolean; title: string | null; lines: string[] };
type Dialog = {
  present: boolean;
  name: string;
  title: string;
  description: string;
  disabled: boolean;
  problem: string;
};
type Opened = { bar: Bar; heading: Heading; calls?: string[] };
type Facts = {
  errors: string[];
  commit: Opened;
  commitDialog: Dialog;
  commitTaken: Dialog;
  nothing: Opened;
  bodyless: { heading: Heading; dialog: Dialog };
  heldBefore: Dialog;
  heldAfter: { dialog: Dialog; bar: Bar };
  pull: Opened;
  branch: Opened;
  branchDialog: Dialog;
  rangeOne: Opened;
  rangeSeveral: Opened;
  savedCommit: Opened;
  savedBranch: Opened;
  savedPull: Opened;
  savedRange: Opened;
};

describe.skipIf(webkit === undefined)(
  "a change view titled from its change, in a real browser",
  () => {
    let f = {} as Facts;

    beforeAll(async () => {
      const { produced: _produced, ...recording } = await lookRoot(scenario());

      f = await collectFacts<Facts>(HARNESS(recording), "change-title");
    }, scaledTimeout(180000));

    it("raises no page error", () => {
      expect(f.errors).toEqual([]);
    });

    it("titles a commit with its subject in the toolbar and the heading, with the chip dated", () => {
      expect(f.commit.bar.present).toBe(true);
      expect(f.commit.heading.present).toBe(true);
      expect(f.commit.bar.name).toBe("Add the middle thing");
      expect(f.commit.bar.nameTitle).toBe(f.commit.bar.name);
      expect(f.commit.heading.title).toBe(f.commit.bar.name);
      expect(f.commit.bar.chip).toBe("commit bbbbbbb · 17 Nov");
      expect(f.commit.heading.lines).toEqual([
        "First paragraph wraps here.",
        "Ken · 17 Nov 2026 16:39 · 2 files on the canvas",
      ]);
    });

    it("opens the save dialog with the name, title and description filled in and Save enabled", () => {
      expect(f.commitDialog.present).toBe(true);
      expect(f.commitDialog.name).toBe("add-the-middle-thing");
      expect(f.commitDialog.title).toBe(f.commit.bar.name);
      expect(f.commitDialog.description).toBe("First paragraph wraps here.");
      expect(f.commitDialog.disabled).toBe(false);
    });

    it("disables Save and names the problem when the default name already exists", () => {
      expect(f.commitTaken.present).toBe(true);
      expect(f.commitTaken.disabled).toBe(true);
      expect(f.commitTaken.problem).toBe("taken already exists");
    });

    it("shows the chip text as the title, never Change, when the detail is all null", () => {
      expect(f.nothing.bar.present).toBe(true);
      expect(f.nothing.heading.present).toBe(true);
      expect(f.nothing.bar.name).toBe("commit bbbbbbb");
      expect(f.nothing.bar.name).not.toBe("Change");
      expect(f.nothing.bar.chip).toBe("commit bbbbbbb");
      expect(f.nothing.heading.title).toBe("commit bbbbbbb");
      expect(f.nothing.heading.lines).toEqual(["2 files on the canvas"]);
      expect(f.nothing.calls).toEqual([`commit:${"b".repeat(40)}`]);
    });

    it("saves a body-less commit enabled with its facts line as the description", () => {
      expect(f.bodyless.heading.present).toBe(true);
      expect(f.bodyless.heading.lines).toEqual([
        "Ken · 17 Nov 2026 16:39 · 2 files on the canvas",
      ]);
      expect(f.bodyless.dialog.present).toBe(true);
      expect(f.bodyless.dialog.description).toBe(f.bodyless.heading.lines[0]);
      expect(f.bodyless.dialog.disabled).toBe(false);
    });

    it("never overwrites what is typed when the fetch resolves with the dialog open", () => {
      expect(f.heldBefore.name).toBe("commit-bbbbbbb");
      expect(f.heldBefore.title).toBe("commit bbbbbbb");
      expect(f.heldAfter.bar.name).toBe("Add the middle thing");
      expect(f.heldAfter.dialog.description).toBe("typed by hand");
      expect(f.heldAfter.dialog.title).toBe("my title");
      expect(f.heldAfter.dialog.name).toBe("commit-bbbbbbb");
    });

    it("titles a pull request #N title with its state and checks", () => {
      expect(f.pull.bar.present).toBe(true);
      expect(f.pull.heading.present).toBe(true);
      expect(f.pull.bar.name).toBe("#9 Gift cards");
      expect(f.pull.bar.chip).toBe("pull request #9");
      expect(f.pull.heading.title).toBe("#9 Gift cards");
      expect(f.pull.heading.lines).toEqual([
        "Para one wraps.",
        "lc · open · checks pending · 2 ahead, 1 behind main · 2 files on the canvas",
      ]);
      expect(f.pull.calls).toEqual(["pr:9"]);
    });

    it("titles a branch from its open pull request with two facts lines", () => {
      expect(f.branch.bar.present).toBe(true);
      expect(f.branch.heading.present).toBe(true);
      expect(f.branch.bar.name).toBe("#1026 feat(app): show length");
      expect(f.branch.bar.chip).toBe("branch feature/x");
      expect(f.branch.heading.title).toBe(f.branch.bar.name);
      expect(f.branch.heading.lines).toEqual([
        "2 ahead, 1 behind main · Ken · pull request #1026, open",
        "2 files on the canvas",
      ]);
      expect(f.branch.calls).toEqual(["branch:feature/x"]);
      expect(f.branchDialog.description).toBe(f.branch.heading.lines[0]);
      expect(f.branchDialog.disabled).toBe(false);
    });

    it("titles a range by one author and by several", () => {
      expect(f.rangeOne.bar.present).toBe(true);
      expect(f.rangeOne.bar.name).toBe("3 commits, ccccccc to aaaaaaa");
      expect(f.rangeOne.bar.chip).toBe("ccccccc to aaaaaaa");
      expect(f.rangeOne.heading.title).toBe(f.rangeOne.bar.name);
      expect(f.rangeOne.heading.lines).toEqual([
        "Newest and 2 earlier commits",
        "Ken · 14 Nov 2023 22:13 · 2 files on the canvas",
      ]);
      expect(f.rangeOne.calls).toEqual([]);
      expect(f.rangeSeveral.heading.lines[1]).toBe(
        "several authors · 14 Nov 2023 22:13 · 2 files on the canvas",
      );
    });

    it("keeps a saved commit view's name and heading and dates its chip", () => {
      expect(f.savedCommit.bar.present).toBe(true);
      expect(f.savedCommit.heading.present).toBe(true);
      expect(f.savedCommit.bar.name).toBe("saved-commit");
      expect(f.savedCommit.heading.title).toBe("Saved title");
      expect(f.savedCommit.heading.lines).toEqual(["Saved description"]);
      expect(f.savedCommit.bar.chip).toBe("commit bbbbbbb · 17 Nov");
      expect(f.savedCommit.calls).toEqual([`commit:${"b".repeat(40)}`]);
    });

    it("makes no detail call for a saved branch, pull request or range view", () => {
      for (const one of [f.savedBranch, f.savedPull, f.savedRange]) {
        expect(one.bar.present).toBe(true);
        expect(one.heading.present).toBe(true);
        expect(one.heading.title).toBe("Saved title");
        expect(one.calls).toEqual([]);
      }

      expect(f.savedBranch.bar.chip).toBe("branch feature/x");
      expect(f.savedPull.bar.chip).toBe("pull request #9");
      expect(f.savedRange.bar.chip).toBe("ccccccc to aaaaaaa");
    });
  },
);
