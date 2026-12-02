import type { Io } from "../../cli/src/cli";
import { historyIo } from "../../cli/test/support/in-process-history";
import {
  type ForgePullRequest,
  type ForgeState,
  forgeProgram,
  type Program,
} from "../../cli/test/support/index";
import { FAKE_WORKER, here } from "../src/look-page";
import type { Bridge } from "./app-harness";
import { REPOSITORY } from "./in-process-root";
import {
  digestOf,
  type LookScenario,
  type LookStage,
  lookRoot,
  scanProgram,
} from "./look-root";

export type Root = Parameters<LookStage["run"]>[0];

export type Change = { path: string; text: string | null };

export type Step = { subject: string; changes: Change[]; at?: number };

export const IDS = ["p/a.py", "p/b.py", "p/c.py", "p/d.py"];

const TEXT = "def f():\n    return 1\n";

const SELECTION = {
  extensions: [".py"],
  skip_directory_names: [],
  skip_directory_prefixes: [],
  skip_directory_suffixes: [],
  skip_directories_containing: [],
  skip_file_globs: [],
};

export const ANSWERS = {
  watch_git: null,
  unwatch_git: null,
  watch_views: null,
  watch_responsibilities: null,
  "view.save": { ok: { text: "{}\n" } },
};

const lines = (count: number, tag: string) =>
  Array.from({ length: count }, (_, index) => `${tag} ${index}\n`).join("");

export const MAIN_STEPS: Step[] = [
  {
    subject: "Root",
    changes: [
      { path: "p/a.py", text: lines(8, "a") },
      { path: "p/d.py", text: lines(8, "d") },
    ],
  },
  { subject: "Oldest", changes: [{ path: "p/d.py", text: lines(9, "d") }] },
  { subject: "Older", changes: [{ path: "p/a.py", text: lines(9, "a") }] },
  {
    subject: "Middle",
    changes: [
      { path: "p/b.py", text: lines(8, "b") },
      { path: "p/c.py", text: lines(8, "c") },
    ],
  },
  { subject: "Newest", changes: [{ path: "p/a.py", text: lines(10, "a") }] },
];

export const WORDS_STEPS: Step[] = [
  { subject: "Root", changes: [{ path: "p/a.py", text: lines(8, "a") }] },
  { subject: "Version bump", changes: [] },
  {
    subject: "Docs only",
    changes: [{ path: "docs/x.md", text: "docs\n" }],
  },
  { subject: "Newest", changes: [{ path: "p/a.py", text: lines(9, "a") }] },
];

export const GHOST_STEPS: Step[] = [
  { subject: "Ghost root", changes: [{ path: "p/a.py", text: lines(8, "a") }] },
  {
    subject: "Ghost range",
    changes: [
      { path: "p/ghost.py", text: lines(8, "g") },
      { path: "p/b.py", text: lines(8, "b") },
    ],
  },
];

export function apply(root: Root, step: Step): string {
  for (const { path, text } of step.changes) {
    const target = `${root.repository}/${path}`;

    if (text === null) {
      root.io.files.remove(target);
    } else {
      root.io.files.writeFile(target, text);
    }
  }

  return root.repositories.commitAll(root.repository, step.subject, {
    author: "Ken",
    ...(step.at === undefined ? {} : { at: step.at }),
  });
}

export function onBranch(
  root: Root,
  branch: string,
  base: string | null,
  step: Step,
): string {
  root.repositories.checkout(root.repository, branch, base ?? undefined);

  const tip = apply(root, step);

  root.repositories.checkout(root.repository, "main");
  scaffold.restore();

  return tip;
}

const scaffold: { restore: () => void } = { restore: () => {} };

const SCAFFOLD = [
  "api/src/a.ts",
  "api/tests/a.test.ts",
  "package.json",
  "api/package.json",
  ".gitignore",
  ".recognizer/config.yaml",
  ...IDS,
];

export type Built = { shas: Record<string, string>; restore: () => void };

export function buildMain(root: Root, steps: Step[] = MAIN_STEPS): Built {
  const kept = SCAFFOLD.filter((path) => !path.startsWith("p/")).flatMap(
    (path) => {
      const target = `${root.repository}/${path}`;

      return root.io.files.exists(target)
        ? [[target, root.io.files.readFile(target)] as const]
        : [];
    },
  );

  root.repositories.reset(root.repository);

  for (const path of SCAFFOLD) {
    root.io.files.remove(`${root.repository}/${path}`);
  }

  const shas: Record<string, string> = {};

  steps.forEach((step, index) => {
    shas[step.subject] = apply(root, {
      ...step,
      at: step.at ?? 1700000000 + index * 100,
    });
  });

  const restore = () => {
    for (const [target, text] of kept) {
      root.io.files.writeFile(target, text);
    }
  };

  scaffold.restore = restore;

  return { shas, restore };
}

export const more = (subject: string, changes: Change[], at: number): Step => ({
  subject,
  changes,
  at,
});

export { lines };

export const FEATURE: Step = {
  subject: "Gift cards",
  at: 1700000250,
  changes: [
    { path: "p/a.py", text: lines(11, "a") },
    { path: "p/b.py", text: lines(8, "fb") },
    { path: "p/d.py", text: null },
    { path: "docs/x.md", text: "docs\n" },
  ],
};

export type World = {
  shas: Record<string, string>;
  feature: string;
  docs: string;
  state: ForgeState;
};

export function ask(
  via: Bridge,
  op: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  return via.invoke("core_call", { op, args });
}

type Ref = { ref?: string; mergeBase?: string | null };
type Rows = { rows?: { name?: string; sha?: string; parents?: string[] }[] };

const okOf = <T>(reply: unknown): T | undefined =>
  (reply as { ok?: T } | null)?.ok;

type Range = { baseCommit?: string | null; headCommit?: string | null };
type Marked = { files?: unknown[] };
type Facted = Ref & { changes?: unknown[] };
type Listed = { sha?: string; parents?: string[]; changes?: unknown[] };

export async function readRange(
  via: Bridge,
  base: string,
  head: string,
  changes: unknown[] | undefined,
): Promise<void> {
  const range = okOf<Range>(await ask(via, "view.range", { base, head }));

  if (
    range?.baseCommit === undefined ||
    range.baseCommit === null ||
    range.headCommit === undefined ||
    range.headCommit === null
  ) {
    return;
  }

  await ask(via, "view.scans", { commit: range.headCommit });
  await ask(via, "view.scans", { commit: range.baseCommit });

  const marks = okOf<Marked>(
    await ask(via, "view.marks", {
      base: range.baseCommit,
      head: range.headCommit,
    }),
  );

  await ask(via, "view.members", {
    base: range.baseCommit,
    head: range.headCommit,
  });

  if (marks?.files !== undefined && changes !== undefined) {
    await ask(via, "view.classify", { marked: marks.files, changes });
  }
}

export async function readAll(via: Bridge): Promise<void> {
  const history = okOf<{ rows?: Listed[] }>(await ask(via, "history.list"));
  const rows = history?.rows ?? [];

  for (let newer = 0; newer < rows.length; newer += 1) {
    for (let older = newer; older < rows.length; older += 1) {
      const base = rows[older]?.parents?.[0];

      if (base !== undefined) {
        await readRange(
          via,
          base,
          rows[newer]?.sha as string,
          rows[newer]?.changes,
        );
      }
    }
  }

  const branches = okOf<Rows>(await ask(via, "history.branches"));
  const names = (branches?.rows ?? []).map((row) => row.name);
  const named = okOf<Facted[]>(
    await ask(via, "history.facts", { refs: names }),
  );
  const pulls = okOf<Rows>(await ask(via, "history.pulls"));
  const shas = (pulls?.rows ?? []).map((row) => row.sha);
  const headed = okOf<Facted[]>(
    await ask(via, "history.facts", { refs: shas }),
  );

  for (const { ref, mergeBase, changes } of [
    ...(named ?? []),
    ...(headed ?? []),
  ]) {
    if (mergeBase !== null && mergeBase !== undefined) {
      await readRange(via, mergeBase, ref as string, changes);
    }
  }
}

export type Options = {
  steps?: Step[];
  branches?: boolean;
  gh?: ForgeState | null;
  onlyDocsPull?: boolean;
  stages?: (world: World) => LookStage[];
};

function treeScan(call: Parameters<Program>[0]): ReturnType<Program> {
  const repository = call.args[1] ?? REPOSITORY;
  const present = IDS.filter((id) => call.files.exists(`${repository}/${id}`));
  const all = [...present].sort();

  return scanProgram(
    {
      selection: SELECTION,
      files: all.map((path) => ({
        path,
        hash: digestOf(call.files.readFile(`${repository}/${path}`)),
      })),
      modules: all.map((id) => ({ id, kind: "module" })),
      edges:
        all.includes("p/a.py") && all.includes("p/b.py")
          ? [
              {
                from: "p/a.py",
                to: "p/b.py",
                kind: "depends",
                line: 1,
                names: ["f"],
              },
            ]
          : [],
      foreign: [],
    },
    ["python"],
  )(call);
}

export function newWorld(options: Options): World {
  return {
    shas: {},
    feature: "",
    docs: "",
    state: options.gh ?? { pullRequests: [] },
  };
}

export function scenario(
  options: Options = {},
  world: World = newWorld(options),
): LookScenario {
  return {
    answers: ANSWERS,
    files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
    programs: {
      "recognizer-scan-typescript": treeScan,
      ...(options.gh === null ? {} : { gh: forgeProgram(world.state) }),
    },
    warm: async (root) => {
      historyIo.current = root.io as unknown as Io;

      const built = buildMain(root, options.steps);

      world.shas = built.shas;

      if (options.branches !== false) {
        world.feature = onBranch(root, "feature/x", built.shas.Older, FEATURE);
        world.docs = onBranch(root, "docs/only", built.shas.Middle, {
          subject: "Docs",
          at: 1700000260,
          changes: [{ path: "docs/y.md", text: "docs y\n" }],
        });
        root.repositories.deleteBranch(root.repository, "docs/only");
        onBranch(root, "spike", built.shas.Older, {
          subject: "Spike",
          at: 1700000150,
          changes: [],
        });
        root.repositories.remote(
          root.repository,
          "origin/main",
          built.shas.Newest,
        );
        root.repositories.originHead(root.repository, "origin/main");
        root.repositories.tag(root.repository, "v0.1.0", built.shas.Oldest);
      }

      built.restore();

      if (options.gh === undefined) {
        world.state.pullRequests =
          options.branches === false
            ? []
            : pulls(world, options.onlyDocsPull === true);
      }
    },
    stages: options.stages?.(world) ?? [],
  };
}

export function pulls(world: World, onlyDocs: boolean): ForgePullRequest[] {
  const base = {
    author: { login: "lc" },
    isDraft: false,
    statusCheckRollup: [],
  };
  const all: ForgePullRequest[] = [
    {
      ...base,
      number: 9,
      title: "Gift cards",
      headRefName: "feature/x",
      headRefOid: world.feature,
      updatedAt: "2026-11-10T10:00:00Z",
    },
    {
      ...base,
      number: 10,
      title: "Docs only",
      headRefName: "docs/only",
      headRefOid: world.docs,
      updatedAt: "2026-11-10T09:00:00Z",
    },
  ];

  return onlyDocs ? all.slice(1) : all;
}

export function stage(
  name: string,
  change: (root: Root) => void | Promise<void> = () => {},
): LookStage {
  return {
    name,
    run: async (root) => {
      await change(root);
      await readAll(root.bridge);
    },
  };
}

const KIT = `
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
const out = { errors: [] };
window.addEventListener("error", (e) => out.errors.push(e.message));
window.addEventListener("unhandledrejection", (e) => out.errors.push(String(e.reason && e.reason.message || e.reason)));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async (n = 10) => { for (let i = 0; i < n; i++) { await frame(); } };
const click = (node) => { if (!node) { throw new Error("missing node " + (window.__last || "")); } return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const host = document.getElementById("content");
const footer = document.getElementById("footer");
const q = (selector) => { window.__last = selector; return host.querySelector(selector); };
const all = (selector) => [...host.querySelectorAll(selector)];
const rowFor = (text) => all(".commits-row").find((r) => r.textContent.includes(text));
const tabNamed = (name) => all(".commits-tab").find((t) => t.textContent === name);
const slotText = (which) => q(".commits-slot." + which + " .commits-slot-value").textContent;
const slotHint = (which) => { const n = q(".commits-slot." + which + " .commits-slot-hint"); return n === null ? null : n.textContent; };
const guide = () => q(".commits-summary").textContent;
const modeButton = (which) => q(".commits-mode-" + which);
const titlesOf = (selector) => all(selector).map((r) => r.querySelector(".commits-row-title").textContent);
const endBadges = () => all(".commits-row").filter((r) => r.querySelector(".commits-picked")).map((r) => r.querySelector(".commits-row-title").textContent + ":" + r.querySelector(".commits-picked").textContent);
const hover = (node, type, x = 60, y = 60) => node.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: type === "pointerdown" }));
const emit = (name, payload = null) => { const bridge = window.__lookBridge; for (const id of bridge.listening.get(name) || []) { const callback = bridge.callbacks.get(id); if (callback) callback({ event: name, id, payload }); } };
const rangeOf = (args) => args.base + ".." + args.head;
let drawn = null;
const sentOps = (op) => drawn.sent().filter((one) => one.command === "core_call" && one.args.op === op).map((one) => one.args.args);
const reads = () => ({ history: sentOps("history.list").length, branches: sentOps("history.branches").length, pullRequests: sentOps("history.pulls").length });
const sentCount = (command) => drawn.sent().filter((one) => (one.command === "core_call" ? one.args.op : one.command) === command).length;
const ranges = () => sentOps("view.range").map(rangeOf);
const draw = async (name, options = {}) => {
  if (drawn) drawn.dispose();
  host.replaceChildren();
  footer.replaceChildren();
  if (window.__lookBridge) { for (const name of ["git-changed", "tauri://focus"]) window.__lookBridge.listening.delete(name); }
  try { localStorage.clear(); } catch (e) {}
  const recording = RECS[name];
  const answers = pageAnswers(recording, { views: options.views || [] });
  drawn = await drawRecording(host, recording, { until: options.until || "base", ...(options.hold ? { hold: options.hold } : {}), answer: options.answer ? (command, args) => { const own = options.answer(command, args); return own === undefined ? answers(command, args) : own; } : answers });
  await tick();
  return drawn;
};
const openPanel = async () => { click(q(".rail-commits")); await tick(); };
const gate = (match, armed = true) => { const state = { on: armed }; const held = []; const hold = (command, args) => state.on && command === "core_call" && match(args.op, args.args) ? new Promise((resolve) => held.push(resolve)) : undefined; return { hold, held, state, release: async () => { held.splice(0).forEach((run) => run()); await tick(); } }; };
`;

export function pageHarness(
  recordings: Record<string, unknown>,
  body: string,
): string {
  return `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const RECS = ${JSON.stringify(recordings)};
${KIT}
const facts = out;
(async () => {
${body}
  if (drawn) drawn.dispose();
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;
}

export async function recorded(
  options: Options,
): Promise<Record<string, unknown>> {
  const world = newWorld(options);
  const { produced: _produced, ...recording } = await lookRoot(
    scenario(options, world),
  );

  return { ...recording, shas: world.shas, feature: world.feature };
}
