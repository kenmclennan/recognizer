import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { untilHolds } from "../app-harness";
import {
  digestOf,
  editedAfterScan,
  type LookStage,
  lookRoot,
  scanProgram,
} from "../look-root";

type Root = Parameters<LookStage["run"]>[0];

const IDS = ["app/hub.py", "app/a.py", "lib/c.py"];
const TEXT = "X = 1\n";
const BASELINE = ".recognizer/baselines/violations.json";
const OVERLAY = ".recognizer/cache/overlays/cov.json";

const edge = (from: string, to: string) => ({
  from,
  to,
  kind: "depends",
  line: 1,
  names: ["X"],
});

const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: IDS.map((id) => ({ id, kind: "module", members: [] })),
  edges: [edge("app/hub.py", "app/a.py"), edge("app/hub.py", "lib/c.py")],
  foreign: [],
};

const lastRun = (root: Root) => {
  const states = (root.lines as Record<string, unknown>[]).filter(
    (line) => typeof line.state === "object" && line.state !== null,
  );
  const last = states[states.length - 1]?.state as
    | { run?: unknown }
    | undefined;

  return last?.run ?? null;
};

const rescan = async (root: Root) => {
  const host = await untilHolds(root.service, () => root.view.explorer()?.host);

  host.run(null);

  for (let round = 0; round < 600 && host.running(); round += 1) {
    await root.service.signal(100);
  }

  for (let round = 0; round < 200 && lastRun(root) !== null; round += 1) {
    await root.service.signal(50);
  }
};

const rescanning = (name: string, change: (root: Root) => void): LookStage => ({
  name,
  run: async (root) => {
    change(root);
    await rescan(root);
  },
});

const first: LookStage = { name: "first", run: async () => {} };

const withEdits = (stages: LookStage[]): LookStage[] =>
  stages.flatMap((stage) =>
    stage === first
      ? [stage]
      : [
          editedAfterScan(`${stage.name}Edited`, { "app/a.py": "X = 2\n" }),
          {
            name: stage.name,
            run: async (root: Root) => {
              root.io.files.writeFile(`${root.repository}/app/a.py`, TEXT);

              await stage.run(root);
            },
          },
        ],
  );

const scenario = (
  files: Record<string, string> = {},
  stages: LookStage[] = [first],
) => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: {
    ...Object.fromEntries(IDS.map((id) => [id, TEXT])),
    ...files,
  },
  programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["python"]) },
  stages: withEdits(stages),
});

const remove =
  (...paths: string[]) =>
  (root: Root) => {
    for (const path of paths) {
      root.io.files.remove(`${root.repository}/${path}`);
    }
  };

const VALID_BASELINE = '{"schema_version":1,"violations":[]}\n';

const write = (files: Record<string, string>) => (root: Root) => {
  for (const [path, text] of Object.entries(files)) {
    root.io.files.writeFile(`${root.repository}/${path}`, text);
  }
};

const baselineScenario = () =>
  scenario({ [BASELINE]: "{nope" }, [
    first,
    rescanning(
      "second",
      write({ ".recognizer/policy.yaml": "entry:\n  - app/**\n" }),
    ),
    rescanning(
      "third",
      write({ ".recognizer/policy.yaml": "entry:\n  - lib/**\n" }),
    ),
  ]);

const threeScenario = () =>
  scenario({}, [
    first,
    rescanning("bad", write({ [BASELINE]: "{nope", [OVERLAY]: "{" })),
    rescanning("baselineFixed", write({ [BASELINE]: VALID_BASELINE })),
    rescanning("allFixed", remove(OVERLAY)),
  ]);

const SCAN_NOTICE = "scan.go.json is not valid JSON: x";

const withScanNotice = <
  T extends {
    commands: {
      command: string;
      args: Record<string, unknown>;
      reply: unknown;
    }[];
    commandMarks?: Record<string, number>;
  },
>(
  recording: T,
): T => {
  const marks = recording.commandMarks ?? {};
  const from = marks.first ?? 0;
  const to = marks.baselineFixed ?? recording.commands.length;

  recording.commands.slice(from, to).forEach(({ command, args, reply }) => {
    const answer = (reply as { ok?: { notices?: string[] } } | null)?.ok;

    if (
      command === "core_call" &&
      args.op === "structure.read" &&
      answer !== undefined
    ) {
      answer.notices = [SCAN_NOTICE];
    }
  });

  return recording;
};

const driftScenario = () =>
  scenario({ ".recognizer/policy.yaml": "entry:\n  - app/**\n  - gone/**\n" });

const freshScenario = () =>
  scenario({}, [first, rescanning("again", () => {})]);

const keepScenario = () =>
  scenario({}, [
    first,
    rescanning("broken", (root) =>
      root.io.files.writeFile(`${root.repository}/${BASELINE}`, "{nope"),
    ),
    rescanning("fixed", remove(BASELINE)),
  ]);

const viewsScenario = () =>
  scenario({}, [first, rescanning("second", () => {})]);

const HARNESS = (recordings: Record<string, unknown>) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const recordings = ${JSON.stringify(recordings)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node, what = "node") => { if (!node) throw new Error("missing " + what); return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
const host = document.getElementById("content");
const footerHost = document.getElementById("footer");
const q = (selector) => host.querySelector(selector);
const fq = (selector) => footerHost.querySelector(selector);
const fall = (selector) => [...footerHost.querySelectorAll(selector)];
const rows = () => fall(".message-list .msg .msg-text").map((n) => n.textContent);
const viewText = (steps, commit) => JSON.stringify({ schema_version: 1, description: "d", commit, steps }, null, 2) + "\\n";
const pick = (module) => ({ kind: "pick", module });
const facts = {};

const fire = (event, payload = null) => { const bridge = window.__lookBridge; for (const id of bridge.listening.get(event) || []) bridge.callbacks.get(id)({ event, id, payload }); };

async function open(name, options = {}) {
  host.replaceChildren();
  footerHost.replaceChildren();
  const recording = recordings[name];
  const store = new Map(Object.entries(options.files || {}).map(([view, steps]) => [view, viewText(steps, recording.loaded.scans[0].document.commit)]));
  const starts = recording.commands.filter((c) => c.command === "core_call" && c.args.op === "scan.start");
  let begun = 0;
  const base = (command, args) => command === "core_call" && args.op === "scan.start" && starts.length > 0 ? starts[Math.min(begun++, starts.length - 1)].reply : pageAnswers(recording, { views: [...store].map(([view, text]) => ({ name: view, text })) })(command, args);
  const answer = (command, args) => {
    if (command === "answer_window_drive") return null;
    if (command === "core_call" && args.op === "view.list") {
      if (options.listError) return { error: options.listError };
      return { ok: { views: [...store].map(([view, text]) => ({ name: view, text })), refused: options.refused || [] } };
    }
    if (command === "core_call" && args.op === "view.save") { const saved = base(command, args); store.set(args.args.name, saved.ok.text); fire("views-changed"); return saved; }
    if (command === "core_call" && args.op === "view.remove") { store.delete(args.args.name); fire("views-changed"); return { ok: null }; }
    return base(command, args);
  };
  const drawn = await drawRecording(host, recording, { until: "first", answer });
  await tick();
  const published = () => drawn.sent().filter((c) => c.command === "publish_window_state").map((c) => c.args.state);
  let requests = 0;
  const drive = async (action, args = []) => {
    requests += 1;
    const request = requests;
    const bridge = window.__lookBridge;
    for (const id of bridge.listening.get("window-drive") || []) bridge.callbacks.get(id)({ event: "window-drive", id, payload: { request, action, args, options: {}, by: "Claude" } });
    for (let i = 0; i < 40; i++) {
      if (drawn.sent().find((c) => c.command === "answer_window_drive" && c.args.request === request)) return;
      await frame();
    }
    throw new Error("no answer for " + action);
  };
  const rescanned = async (mark) => {
    drawn.release(mark + "Edited");
    await drawn.drained();
    await tick();
    if (!q(".scan-run")) { click(q(".rail-scan"), "rail-scan"); await tick(); }
    click(q(".scan-run"), "scan-run");
    await tick();
    drawn.release(mark);
    for (let i = 0; i < 20; i++) { await tick(); }
  };
  return { drawn, store, drive, rescanned, published };
}

const ofClass = (name) => fall(".message-list .msg." + name).map((row) => row.textContent);
const baselineState = () => ({ rows: rows(), toast: !fq(".message-toast").hidden, quiet: fq(".bell-badge").classList.contains("quiet") });

(async () => {
  const cond = await open("baseline");
  facts.baselineOnce = baselineState();
  await cond.rescanned("second");
  facts.baselineTwice = rows();
  click(fq(".bell"), "bell");
  click(fq(".message-clear"), "clear");
  escape();
  await cond.rescanned("third");
  facts.baselineAfterClear = rows();
  cond.drawn.dispose();

  const fixed = await open("three");
  await fixed.rescanned("bad");
  facts.three = rows();
  click(fq(".bell"), "bell");
  escape();
  await fixed.rescanned("baselineFixed");
  facts.afterBaselineFixed = { rows: rows(), toastHidden: fq(".message-toast").hidden };
  await fixed.rescanned("allFixed");
  facts.afterAllFixed = { rows: rows(), badgeHidden: fq(".bell-badge").hidden, toastHidden: fq(".message-toast").hidden };
  fixed.drawn.dispose();

  const drift = await open("drift");
  facts.policyProblem = ofClass("warning").filter((t) => t.includes("policy"));
  drift.drawn.dispose();

  const fresh = await open("fresh");
  facts.freshnessEmptyCanvas = rows();
  await fresh.drive("add", ["app/hub.py"]);
  await tick();
  facts.freshness = { rows: rows().filter((t) => t.includes("changed since")), actions: fall(".message-list .msg-act").map((b) => b.textContent) };
  await fresh.rescanned("again");
  facts.freshnessAgain = rows().filter((t) => t.includes("changed since"));
  fresh.drawn.dispose();

  const keep = await open("keep", { files: { a: [pick("app/hub.py")] } });
  await keep.drive("add", ["app/hub.py"]);
  keep.drawn.dispose();
  const kept = await open("keep", { files: { a: [pick("app/hub.py")] } });
  click(q(".rail-views"), "rail-views");
  await tick();
  click(host.querySelector('.views-row[data-view="a"] .views-delete'), "delete a");
  await tick();
  await kept.rescanned("broken");
  await kept.rescanned("fixed");
  facts.eventSurvivesRescan = rows();
  kept.drawn.dispose();

  const dels = await open("views", { files: { a: [pick("app/hub.py"), pick("gone/a.py")], b: [pick("app/a.py"), pick("gone/b.py")] } });
  click(q(".rail-views"), "rail-views");
  await tick();
  const rowOf = (name) => [...host.querySelectorAll(".views-row")].find((r) => r.dataset.view === name);
  click(rowOf("a") && rowOf("a").querySelector(".views-delete"), "delete a");
  await tick();
  click(rowOf("b").querySelector(".views-delete"), "delete b");
  await tick();
  facts.afterDeletes = { rows: rows(), files: [...dels.store.keys()], undos: fall(".message-list .msg-act").map((n) => n.textContent) };
  const undoOf = (name) => fall(".message-list .msg").find((row) => row.textContent.includes("Deleted " + name)).querySelector(".msg-act");
  click(undoOf("a"));
  await tick();
  facts.afterUndoA = { files: [...dels.store.keys()].sort(), actionsLeft: fall(".message-list .msg-act").length };
  click(undoOf("b"));
  await tick();
  facts.afterUndoB = { files: [...dels.store.keys()].sort(), actionsLeft: fall(".message-list .msg-act").length, rows: rows() };
  dels.drawn.dispose();

  const hist = await open("views");
  await hist.drive("add", ["app/hub.py"]);
  await tick();
  await hist.drive("add", ["app/a.py"]);
  await tick();
  facts.history = { rows: rows(), actions: fall(".message-list .msg").map((row) => row.querySelector(".msg-act") ? row.querySelector(".msg-act").textContent : null) };
  hist.drawn.dispose();

  const bad = await open("views", { files: { ok: [pick("app/hub.py")] }, listError: "no folder" });
  await tick();
  facts.listFailed = ofClass("error");
  bad.drawn.dispose();

  const refused = await open("views", { files: { ok: [pick("app/hub.py")] }, refused: ["views/x.json: unreadable"] });
  await tick();
  facts.refused = ofClass("error");
  refused.drawn.dispose();

  const kept2 = await open("views", { files: { ok: [pick("app/hub.py")] }, refused: ["views/x.json: unreadable"] });
  await tick();
  await kept2.rescanned("second");
  facts.refusedKeptSync = ofClass("error").length;
  await tick();
  facts.refusedKept = ofClass("error");
  kept2.drawn.dispose();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("explorer messages in the tray", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const recorded = async (given: ReturnType<typeof scenario>) => {
      const { produced: _produced, ...recording } = await lookRoot(given);

      return recording;
    };

    f = await collectFacts<Facts>(
      HARNESS({
        baseline: await recorded(baselineScenario()),
        three: withScanNotice(await recorded(threeScenario())),
        drift: await recorded(driftScenario()),
        fresh: await recorded(freshScenario()),
        keep: await recorded(keepScenario()),
        views: await recorded(viewsScenario()),
      }),
      "explorer-messages-look",
    );
  }, scaledTimeout(180000));

  it("posts an unreadable baseline once with a toast and an amber badge", () => {
    expect(f.baselineOnce.rows).toHaveLength(1);
    expect(f.baselineOnce.rows[0]).toContain("The baseline cannot be read");
    expect(f.baselineOnce.toast).toBe(true);
    expect(f.baselineOnce.quiet).toBe(false);
  });

  it("posts one warning for a stale policy entry naming the policy file and the entry", () => {
    expect(f.policyProblem).toHaveLength(1);
    expect(f.policyProblem[0]).toContain(".recognizer/policy.yaml");
    expect(f.policyProblem[0]).toContain("gone/**");
  });

  it("does not duplicate the baseline message on a second explorer build", () => {
    expect(f.baselineTwice).toHaveLength(1);
  });

  it("posts no changed-since message for a sensor-only gap, then or again for the same set", () => {
    expect(f.freshnessEmptyCanvas).toEqual([]);
    expect(f.freshness.rows).toEqual([]);
    expect(f.freshness.actions.filter((t: string) => t !== "Undo")).toEqual([]);
    expect(f.freshnessAgain).toEqual([]);
  });

  it("posts the baseline message again after Clear", () => {
    expect(f.baselineAfterClear).toHaveLength(1);
  });

  it("posts a scan file notice, the baseline and an unreadable overlay once each", () => {
    expect(f.three).toHaveLength(3);
    expect(f.three.join(" | ")).toContain("scan.go.json is not valid JSON");
    expect(f.three.join(" | ")).toContain("The baseline cannot be read");
    expect(f.three.join(" | ")).toMatch(/Overlay cov could not be read: .+/);
  });

  it("withdraws the baseline message when the baseline is fixed, with no new toast", () => {
    expect(f.afterBaselineFixed.rows).toHaveLength(2);
    expect(f.afterBaselineFixed.rows.join(" | ")).not.toContain("baseline");
    expect(f.afterBaselineFixed.toastHidden).toBe(true);
  });

  it("hides the badge once every condition is fixed", () => {
    expect(f.afterAllFixed.rows).toEqual([]);
    expect(f.afterAllFixed.badgeHidden).toBe(true);
    expect(f.afterAllFixed.toastHidden).toBe(true);
  });

  it("keeps an event message across rescans while conditions come and go", () => {
    expect(f.eventSurvivesRescan).toEqual(["Deleted a"]);
  });

  it("gives each deletion its own Undo that restores that view once, in any order", () => {
    expect(f.afterDeletes.files).toEqual([]);
    expect(f.afterDeletes.undos).toEqual(["Undo", "Undo"]);
    expect(f.afterUndoA.files).toEqual(["a"]);
    expect(f.afterUndoA.actionsLeft).toBe(1);
    expect(f.afterUndoB.files).toEqual(["a", "b"]);
    expect(f.afterUndoB.actionsLeft).toBe(0);
    expect(f.afterUndoB.rows).toEqual(["Deleted b", "Deleted a"]);
  });

  it("keeps only the newest history message's Undo", () => {
    expect(f.history.rows).toHaveLength(2);
    expect(f.history.actions).toEqual(["Undo", null]);
  });

  it("posts a failed view list as a keyed error", () => {
    expect(f.listFailed).toHaveLength(1);
    expect(f.listFailed[0]).toContain("Could not list saved views");
    expect(f.listFailed[0]).toContain("no folder");
  });

  it("keeps a refused view list message through a rebuild", () => {
    expect(f.refusedKeptSync).toBe(1);
    expect(f.refusedKept).toHaveLength(1);
    expect(f.refusedKept[0]).toContain("views/x.json: unreadable");
  });

  it("posts a refused view file as an error", () => {
    expect(f.refused).toHaveLength(1);
    expect(f.refused[0]).toContain("views/x.json: unreadable");
  });
});
