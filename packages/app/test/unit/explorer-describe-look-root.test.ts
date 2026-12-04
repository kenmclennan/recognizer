import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import type { Program } from "../../../cli/test/support/index";
import { describerManifestText } from "../../../cli/test/support/manifest-text";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import {
  digestOf,
  type LookScenario,
  lookRoot,
  scanProgram,
} from "../look-root";

const IDS = ["p/a.py", "p/b.py", "p/c.py"];
const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);
const STEP_NAMES = ["b described", "c described", "a out of date", "unknown"];

const SCAN = {
  files: IDS.map((path) => ({ path, hash: HASH })),
  modules: IDS.map((id) => ({
    id,
    kind: "module",
    members: [
      { name: "f", kind: "function", exported: true, line: 1, params: [] },
    ],
  })),
  edges: [
    { from: "p/a.py", to: "p/b.py", kind: "depends", line: 1, names: ["f"] },
  ],
  foreign: [],
};

const describer: Program = (call) =>
  call.args[0] === "manifest"
    ? {
        started: true,
        status: 0,
        stdout: describerManifestText("v1"),
        stderr: "",
      }
    : call.args[0] === "run"
      ? { started: true, status: 0, stdout: "A line.\n", stderr: "" }
      : { started: true, status: 0, stdout: "1\n", stderr: "" };

const entry = (line: string, hash: string = HASH) => ({
  line,
  source_hash: hash,
  describer: [
    "/fake-bin/recognizer-describe-fake",
    "run",
    "--model",
    "{model}",
    "{request}",
  ],
  version: "v1",
});

const document = (modules: Record<string, ReturnType<typeof entry>>) =>
  JSON.stringify({ schema_version: 1, modules });

const FILE = ".recognizer/responsibilities.json";

const writing = (name: string, text: string) => ({
  name,
  run: async (root: {
    repository: string;
    io: { files: { writeFile: (path: string, text: string) => void } };
  }) => {
    root.io.files.writeFile(`${root.repository}/${FILE}`, text);
  },
});

const scenario = (): LookScenario => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_responsibilities: null, watch_views: null },
  files: {
    ...Object.fromEntries(IDS.map((id) => [id, TEXT])),
    [FILE]: document({ "p/a.py": entry("A line.") }),
  },
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
    "recognizer-describe-fake": describer,
  },
  stages: [
    { name: "idle", run: async () => {} },
    writing(
      "b described",
      document({ "p/a.py": entry("A line."), "p/b.py": entry("B line.") }),
    ),
    writing(
      "c described",
      document({
        "p/a.py": entry("A line."),
        "p/b.py": entry("B line."),
        "p/c.py": entry("C line."),
      }),
    ),
    writing(
      "a out of date",
      document({
        "p/a.py": entry("A line.", "0".repeat(64)),
        "p/b.py": entry("B line."),
        "p/c.py": entry("C line."),
      }),
    ),
    writing("unknown", "not json"),
  ],
});

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
${FAKE_WORKER}
const recording = ${JSON.stringify(recording)};

const ids = ${JSON.stringify(IDS)};
const names = ${JSON.stringify(STEP_NAMES)};
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const q = (selector) => host.querySelector(selector);

const changed = () => {
  const bridge = window.__lookBridge;
  for (const id of bridge.listening.get("responsibilities-changed") || []) bridge.callbacks.get(id)({ event: "responsibilities-changed", id, payload: null });
};

async function draw() {
  host.replaceChildren();
  const drawn = await drawRecording(host, recording, { until: "idle" });
  await tick();
  return drawn;
}

async function step(drawn, name) {
  drawn.release(name);
  await drawn.drained();
  changed();
  await tick();
}

async function openEverything() {
  click(q('.tree .row[data-path="p"] .name'));
  await tick();
  for (const id of ids) {
    click(q('.tree .row[data-path="' + id + '"] .reye'));
    await tick();
  }
  click(q('.box[data-id="p/b.py"] .box-body'));
  await tick();
  if (!q(".inspector-panel .pswitch")) {
    click(q('.selection-bar [aria-label^="Contents"]'));
    await tick();
  }
}

(async () => {
  const facts = {};

  const early = await draw();
  if (!q(".tree .rows")) {
    facts.first = false;
  } else {
    await step(early, names[0]);
    const narrowFirst = host.innerHTML;
    early.explorer().update(reviveLoaded(recording.loaded));
    facts.first = narrowFirst === host.innerHTML;
  }
  early.dispose();

  const drawn = await draw();
  await openEverything();

  const watched = { tree: ".tree .rows", notes: ".notes-panel", views: ".views-panel", canvas: ".stage", scan: ".scan-panel", inspector: ".inspector-panel" };
  facts.present = Object.fromEntries(Object.entries(watched).map(([key, selector]) => [key, !!q(selector)]));
  facts.filled = Object.fromEntries(Object.entries(watched).map(([key, selector]) => [key, !!q(selector) && q(selector).textContent.trim().length > 0]));
  facts.equivalence = [];
  facts.mutations = {};

  for (const name of names) {
    const counts = {};
    const observers = Object.entries(watched).filter(([, selector]) => q(selector)).map(([key, selector]) => {
      counts[key] = 0;
      const observer = new MutationObserver((records) => { counts[key] += records.length; });
      observer.observe(q(selector), { subtree: true, childList: true, attributes: true, characterData: true });
      return observer;
    });
    await step(drawn, name);
    for (const observer of observers) observer.disconnect();
    facts.mutations[name] = counts;
    const narrow = host.innerHTML;
    drawn.explorer().update(reviveLoaded(recording.loaded));
    facts.equivalence.push({ name, same: narrow === host.innerHTML });
  }

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "describe results re-render only what they change",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const { produced: _produced, ...recording } = await lookRoot(scenario());

      f = await collectFacts<Facts>(
        HARNESS(recording),
        "explorer-describe-look",
      );
    }, scaledTimeout(180000));

    it("draws what a full render draws for the first result after mount", () => {
      expect(f.first).toBe(true);
    });

    it("draws what a full render draws after every scripted describe entry", () => {
      expect(f.equivalence.map((step: { name: string }) => step.name)).toEqual(
        STEP_NAMES,
      );

      for (const step of f.equivalence) {
        expect(step, step.name).toEqual({ name: step.name, same: true });
      }
    });

    it("shows a notes panel and a views panel with content before the scripted steps", () => {
      expect(f.present.notes).toBe(true);
      expect(f.present.views).toBe(true);
      expect(f.filled.notes).toBe(true);
      expect(f.filled.views).toBe(true);
    });

    it("leaves the notes panel and the views panel untouched on every describe entry", () => {
      for (const counts of Object.values(f.mutations) as Record<
        string,
        number
      >[]) {
        expect(counts.notes ?? 0).toBe(0);
        expect(counts.views ?? 0).toBe(0);
      }
    });

    it("re-renders the tree, canvas, inspector and Scan panel when a module's line is written", () => {
      const counts = f.mutations["b described"];

      expect(counts.tree).toBeGreaterThan(0);
      expect(counts.canvas).toBeGreaterThan(0);
      expect(counts.scan).toBeGreaterThan(0);
      expect(counts.inspector).toBeGreaterThan(0);
    });
  },
);
