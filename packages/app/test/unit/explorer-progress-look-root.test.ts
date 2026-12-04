import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { event, type Program } from "../../../cli/test/support/index";
import { describerManifestText } from "../../../cli/test/support/manifest-text";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { untilHolds } from "../app-harness";
import { appSensor } from "../in-process-root";
import {
  digestOf,
  editedAfterScan,
  failingProgram,
  Gate,
  type LookScenario,
  type LookStage,
  lookRoots,
  scanProgram,
} from "../look-root";

type Root = Parameters<LookStage["run"]>[0];

const MEASURE = process.env.RECOGNIZER_MEASURE_PROGRESS === "1";
const REPORTED = "2026-03-01T12:00:00.000Z";
const TEXTS = {
  "app/a.py": "def f():\n    return 1\n",
  "app/b.py": "def f():\n    return 2\n",
} as Record<string, string>;
const IDS = Object.keys(TEXTS);
const HASHES = Object.fromEntries(
  ["app/a.py", "app/b.py"].map((id) => [id, digestOf(TEXTS[id] as string)]),
);
const member = {
  name: "f",
  kind: "function",
  exported: true,
  line: 1,
  params: [],
  returns: "int",
};

const scanOf = (ids: string[], texts: Record<string, string>) => ({
  files: ids.map((path) => ({ path, hash: digestOf(texts[path] as string) })),
  modules: ids.map((id) => ({ id, kind: "module", members: [member] })),
  edges: [],
  foreign: [],
});

const installed = JSON.parse(
  readFileSync(
    here("../../../schema/overlay-examples/valid/crap.json"),
    "utf8",
  ),
);
const overlay = (commit: string) =>
  JSON.stringify({
    ...installed,
    commit,
    inputs: HASHES,
    producer: { name: "crap", version: "0.1.72" },
    values: {
      complexity: { "app/a.py::f": 8, "app/b.py::f": 5 },
      coverage: { "app/a.py::f": 0.5, "app/b.py::f": 0.5 },
      crap: { "app/a.py::f": 8, "app/b.py::f": 5 },
    },
  });
const findings = (commit: string) =>
  JSON.stringify({
    findings_version: 2,
    sensor: { name: "crap", version: "0.1.72" },
    commit,
    modified: false,
    settings: {},
    inputs: HASHES,
    findings: [],
    reported_at: REPORTED,
  });

const FILES = {
  ...TEXTS,
  ".recognizer/cache/overlays/crap.json": overlay,
  ".recognizer/cache/findings/crap.json": findings,
};

const pluginsOf = (
  root: Root,
): { name: string; state: string; phase: string }[] => {
  const states = (root.lines as Record<string, unknown>[]).filter(
    (line) => typeof line.state === "object" && line.state !== null,
  );
  const run = (
    states[states.length - 1]?.state as
      | {
          run?: {
            plugins?: { name: string; state: string; phase: string }[];
          } | null;
        }
      | undefined
  )?.run;

  return run?.plugins ?? [];
};

const untilPlugin = async (root: Root, phase: string, state: string) => {
  for (let round = 0; round < 600; round += 1) {
    if (
      pluginsOf(root).some((one) => one.phase === phase && one.state === state)
    ) {
      return;
    }

    await root.service.signal(100);
  }

  throw new Error(`${phase} never reached ${state}`);
};

const extractDone = (root: Root): number =>
  (root.lines as { line?: string }[]).reduce((most, one) => {
    if (typeof one.line !== "string") {
      return most;
    }

    const parsed = JSON.parse(one.line) as {
      event?: string;
      phase?: string;
      data?: { event?: string; done?: number };
    };

    return parsed.event === "plugin" &&
      parsed.phase === "extract" &&
      parsed.data?.event === "progress"
      ? Math.max(most, parsed.data.done ?? 0)
      : most;
  }, 0);

const untilExtractDone = async (root: Root, done: number) => {
  for (let round = 0; round < 600; round += 1) {
    if (extractDone(root) >= done) {
      return;
    }

    await root.service.signal(100);
  }

  throw new Error(`extract never reported ${done}`);
};

const hostOf = (root: Root) =>
  untilHolds(root.service, () => root.view.explorer()?.host);

const finish = async (root: Root) => {
  const host = await hostOf(root);

  for (let round = 0; round < 600 && host.running(); round += 1) {
    await root.service.signal(100);
  }
};

const heard = async (root: Root) => {
  for (let round = 0; round < 5; round += 1) {
    await root.service.signal(100);
  }
};

const reports = (done: number) =>
  `${event({ event: "progress", done, total: 4, unit: "functions" })}\n`;

const held = () => {
  const gate = new Gate();

  gate.hold();

  return gate;
};

const killed = { started: true, status: 143, stdout: "", stderr: "" };

const reporting =
  (
    program: Program,
    gates: { first: Gate; second: Gate },
    armed: { on: boolean },
  ): Program =>
  (call) => {
    if (call.args[0] !== "run" || !armed.on) {
      return program(call);
    }

    return (async () => {
      call.stderr(reports(1));
      await Promise.race([gates.first.wait(), call.whenKilled()]);
      call.stderr(reports(3));
      await Promise.race([gates.second.wait(), call.whenKilled()]);

      return call.killed ? killed : program(call);
    })();
  };

const idle: LookStage = { name: "idle", run: async () => {} };

const edited = editedAfterScan("edited", {
  "app/b.py": "def f():\n    return 3\n",
});

const withEdit = (stages: LookStage[]): LookStage[] =>
  stages.flatMap((stage, at) => {
    if (stage === idle) {
      return [idle, edited];
    }

    if (stages[at - 1] !== idle) {
      return [stage];
    }

    return [
      {
        name: stage.name,
        run: async (root: Root) => {
          root.io.files.writeFile(
            `${root.repository}/app/b.py`,
            TEXTS["app/b.py"] as string,
          );

          await stage.run(root);
        },
      },
    ];
  });

const SENSOR = appSensor("crap", false, false, () => "");

const scenario = (
  rest: Partial<LookScenario> & { ids?: string[]; texts?: typeof TEXTS } = {},
): LookScenario => {
  const { ids = IDS, texts = TEXTS, ...more } = rest;

  return {
    config:
      "sensors:\n  structure:\n    warnings:\n      complexity: false\n  crap: {}\n",
    answers: { watch_responsibilities: null, watch_views: null },
    files: {
      ...FILES,
      ...Object.fromEntries(ids.map((id) => [id, texts[id] as string])),
    },
    programs: {
      "recognizer-scan-typescript": scanProgram(scanOf(ids, texts), ["python"]),
      "recognizer-sense-crap": SENSOR,
    },
    ticks: { describe: false, ticked: ["crap"] },
    armed: [],
    changed: ["app/b.py"],
    ...more,
    ...(more.stages === undefined ? {} : { stages: withEdit(more.stages) }),
  };
};

const sequence = (): LookScenario => {
  const scanner = { first: held(), second: held() };
  const crap = { first: held(), second: held() };
  const armed = { on: false };
  const base = scanProgram(scanOf(IDS, TEXTS), ["python"]);
  const sensor = appSensor("crap", false, false, () => "");
  const crapRun: Program = (call) => {
    if (call.args[0] !== "run") {
      return sensor(call);
    }

    return (async () => {
      call.stderr(
        `${event({ event: "start", total: 4, unit: "functions" })}\n`,
      );
      call.stderr(reports(1));
      await Promise.race([crap.first.wait(), call.whenKilled()]);
      call.stderr(reports(3));
      await Promise.race([crap.second.wait(), call.whenKilled()]);

      if (call.killed) {
        return killed;
      }

      const at = (flag: string) => call.args[call.args.indexOf(flag) + 1] ?? "";

      call.files.writeFile(at("--output"), findings(at("--commit")));

      return { started: true, status: 0, stdout: "", stderr: "" };
    })();
  };

  return scenario({
    programs: {
      "recognizer-scan-typescript": reporting(base, scanner, armed),
      "recognizer-sense-crap": crapRun,
    },
    stages: [
      idle,
      {
        name: "extracting",
        run: async (root) => {
          armed.on = true;
          root.io.files.writeFile(`${root.repository}/NOTES.md`, "edited\n");
          (await hostOf(root)).run(null);
          await untilExtractDone(root, 1);
          await heard(root);
        },
      },
      {
        name: "extractAdvancing",
        run: async (root) => {
          scanner.first.open();
          await untilExtractDone(root, 3);
          await heard(root);
        },
      },
      {
        name: "sensorRunning",
        run: async (root) => {
          scanner.second.open();
          await untilPlugin(root, "sense", "running");
          await heard(root);
        },
      },
      {
        name: "sensorAdvancing",
        run: async (root) => {
          crap.first.open();
          await heard(root);
        },
      },
      {
        name: "settled",
        run: async (root) => {
          crap.second.open();
          await finish(root);
        },
      },
      editedAfterScan("editedAgain", {
        "app/b.py": "def f():\n    return 4\n",
      }),
    ],
  });
};

const describing = (): LookScenario => {
  const gate = held();
  const manifest: Program = (call) =>
    call.args[0] === "manifest"
      ? {
          started: true,
          status: 0,
          stdout: describerManifestText("v1"),
          stderr: "",
        }
      : call.args[0] === "run"
        ? (async () => {
            await Promise.race([gate.wait(), call.whenKilled()]);

            return call.killed
              ? killed
              : { started: true, status: 0, stdout: "A line.\n", stderr: "" };
          })()
        : { started: true, status: 0, stdout: "1\n", stderr: "" };

  return scenario({
    ticks: { describe: true, ticked: [] },
    programs: {
      "recognizer-scan-typescript": scanProgram(scanOf(IDS, TEXTS), ["python"]),
      "recognizer-sense-crap": SENSOR,
      "recognizer-describe-fake": manifest,
    },
    stages: [
      idle,
      {
        name: "describing",
        run: async (root) => {
          (await hostOf(root)).run(null);
          await untilPlugin(root, "describe", "running");
          await heard(root);
        },
      },
    ],
  });
};

const failing = (): LookScenario =>
  scenario({
    programs: {
      "recognizer-scan-typescript": scanProgram(scanOf(IDS, TEXTS), ["python"]),
      "recognizer-sense-crap": failingProgram(SENSOR, undefined, "broke"),
    },
    stages: [
      idle,
      {
        name: "failing",
        run: async (root) => {
          (await hostOf(root)).run(null);
          await finish(root);
        },
      },
    ],
  });

const BIG = Array.from({ length: 3000 }, (_, i) => `pkg${i % 60}/m${i}.py`);

const SCENARIOS = (): Record<string, LookScenario> => ({
  sequence: sequence(),
  describing: describing(),
  failing: failing(),
  ...(MEASURE
    ? {
        big: scenario({
          ids: BIG,
          texts: Object.fromEntries(BIG.map((id) => [id, TEXTS["app/a.py"]])),
          stages: [idle],
        }),
      }
    : {}),
});

const HARNESS = (recordings: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { reviveLoaded } from ${JSON.stringify(here("../test/look-recording.ts"))};
${FAKE_WORKER}
const recordings = ${JSON.stringify(recordings)};
const MEASURE = ${JSON.stringify(MEASURE)};

const realNow = Date.now.bind(Date);
const origin = ${JSON.stringify(Date.parse(REPORTED))} - realNow();
let skew = 0;
Date.now = () => realNow() + origin + skew;
const ageTicks = [];
const realSetInterval = window.setInterval.bind(window);
window.setInterval = (fn, ms, ...rest) => (ms === 60000 ? (ageTicks.push(fn), 0) : realSetInterval(fn, ms, ...rest));

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const q = (selector) => host.querySelector(selector);
const must = (selector) => { const n = q(selector); if (!n) throw new Error("missing " + selector); return n; };
const qa = (selector) => [...host.querySelectorAll(selector)];

async function mount(name, until) {
  host.replaceChildren();
  document.getElementById("footer").replaceChildren();
  const recording = recordings[name];
  const drawn = await drawRecording(host, recording, { until, answer: pageAnswers(recording) });
  await tick();
  return drawn;
}

async function openEverything() {
  click(q('.tree .row[data-path="app"] .name'));
  await tick();
  for (const id of ["app/a.py", "app/b.py"]) {
    click(q('.tree .row[data-path="' + id + '"] .reye'));
    await tick();
  }
  click(q(".metrics-toggle"));
  await tick();
  click(q('.metric-row[data-metric="crap/crap"]'));
  await tick();
}

async function run() {
  if (!q(".scan-run")) { click(q(".rail-scan")); await tick(); }
  click(q(".scan-run"));
  await tick();
}

async function reopenMetrics() {
  if (!q('.tree .row[data-path="app/a.py"]')) {
    click(must('.tree .row[data-path="app"] .name'));
    await tick();
  }
  for (const id of ["app/a.py", "app/b.py"]) {
    if (!q('.box[data-id="' + id + '"]')) {
      click(must('.tree .row[data-path="' + id + '"] .reye'));
      await tick();
    }
  }
  if (!q(".metric-bar")) {
    click(must(".metrics-toggle"));
    await tick();
    click(must('.metric-row[data-metric="crap/crap"]'));
    await tick();
  }
  if (!q(".metric-row")) {
    click(must(".metrics-toggle"));
    await tick();
  }
}

async function step(drawn, name, facts, loaded) {
  await reopenMetrics();
  const explorer = drawn.explorer();
  explorer.refreshPanel();
  await tick();
  const narrow = host.innerHTML;
  facts.marks[name] = markOf();
  facts.notes[name] = notesOf();
  facts.changed[name] = changedOf();
  explorer.update(loaded);
  facts.equivalence.push({ name, same: narrow === host.innerHTML });
}

const markOf = () => qa(".findings-line, .findings-fresh-text").map((n) => n.textContent).join("|");
const notesOf = () => qa(".metric-note").map((n) => n.textContent).join("|");
const changedOf = () => qa(".changed-label").length + "|" + qa(".disc-fill.grey").length;

(async () => {
  const facts = { equivalence: [], marks: {}, notes: {}, changed: {} };
  const loaded = reviveLoaded(recordings.sequence.loaded);

  const drawn = await mount("sequence", "idle");
  drawn.release("edited");
  await tick();
  await openEverything();

  const explorer = drawn.explorer();
  explorer.refreshPanel();
  const right = host.innerHTML;
  explorer.update(loaded);
  facts.afterFull = right === host.innerHTML;

  await step(drawn, "idle", facts, loaded);

  await run();
  drawn.release("extracting");
  await drawn.drained();
  await tick();
  await step(drawn, "extracting", facts, loaded);

  const watched = { tree: ".tree .rows", notes: ".notes-panel", views: ".views-panel", canvas: ".stage", scan: ".scan-panel", rail: ".rail" };
  const counts = {};
  const observers = Object.entries(watched).map(([key, selector]) => {
    counts[key] = 0;
    const observer = new MutationObserver((records) => { counts[key] += records.length; });
    observer.observe(q(selector), { subtree: true, childList: true, attributes: true, characterData: true });
    return observer;
  });
  drawn.release("extractAdvancing");
  await drawn.drained();
  await tick();
  for (const observer of observers) observer.disconnect();
  facts.mutations = counts;
  await step(drawn, "extractAdvancing", facts, loaded);

  const ageOf = () => qa(".metric-group-age").map((n) => n.textContent).find((text) => text !== "") ?? "";
  const stageMutations = { count: 0 };
  const stageObserver = new MutationObserver((records) => { stageMutations.count += records.length; });
  stageObserver.observe(q(".stage"), { subtree: true, childList: true, attributes: true, characterData: true });
  facts.ageBefore = ageOf();
  skew = 3 * 60000;
  for (const run of ageTicks) run();
  await tick();
  stageObserver.disconnect();
  facts.ageAfter = ageOf();
  facts.ageStageMutations = stageMutations.count;
  facts.ageTickers = ageTicks.length;
  skew = 0;

  for (const name of ["sensorRunning", "sensorAdvancing", "settled"]) {
    drawn.release(name);
    await drawn.drained();
    await tick();
    if (name === "settled") {
      drawn.release("editedAgain");
      await tick();
    }
    await step(drawn, name, facts, loaded);
  }
  drawn.dispose();

  for (const name of ["describing", "failing"]) {
    const one = await mount(name, "idle");
    one.release("edited");
    await tick();
    await openEverything();
    await run();
    one.release(name);
    await one.drained();
    await tick();
    await step(one, name, facts, reviveLoaded(recordings[name].loaded));
    one.dispose();
  }

  if (MEASURE) {
    const big = await mount("big", "idle");
    const times = [];
    for (let i = 0; i < 30; i++) {
      const start = performance.now();
      big.explorer().refreshPanel();
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    facts.median = times[15];
    big.dispose();
  }

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "progress updates re-render only what they change",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const named = await lookRoots(SCENARIOS());
      const recordings = Object.fromEntries(
        Object.entries(named).map(([name, { produced: _, ...one }]) => [
          name,
          one,
        ]),
      );

      f = await collectFacts<Facts>(
        HARNESS(recordings),
        "explorer-progress-look",
      );
    }, scaledTimeout(180000));

    it("draws what a full render draws right after a full render", () => {
      expect(f.afterFull).toBe(true);
    });

    it("draws what a full render draws after every scripted progress step", () => {
      for (const step of f.equivalence) {
        expect(step, step.name).toEqual({ name: step.name, same: true });
      }
    });

    it("leaves the tree, notes panel, views panel and canvas untouched when only the Scan panel text changes", () => {
      expect(f.mutations.tree).toBe(0);
      expect(f.mutations.notes).toBe(0);
      expect(f.mutations.views).toBe(0);
      expect(f.mutations.canvas).toBe(0);
      expect(f.mutations.scan).toBeGreaterThan(0);
    });

    it("touches the rail when only the Scan panel text changes", () => {
      expect(f.mutations.rail).toBeGreaterThan(0);
    });

    it("advances the canvas metric header age on the minute tick during a scan without redrawing the canvas", () => {
      expect(f.ageTickers).toBe(1);
      expect(f.ageBefore).not.toBe("");
      expect(f.ageAfter).not.toBe(f.ageBefore);
      expect(f.ageAfter).toBe("measured 3 minutes ago");
      expect(f.ageStageMutations).toBe(0);
    });

    it("moves the Findings line when the structure row flips from extracting to settled", () => {
      expect(f.marks.extracting).not.toBe(f.marks.settled);
    });

    it("moves the canvas changed boxes when the structure row flips from extracting to settled", () => {
      expect(f.changed.extracting).not.toBe(f.changed.settled);
    });

    it("moves the canvas metric note when a sensor's done count advances", () => {
      expect(f.notes.sensorRunning).not.toBe(f.notes.sensorAdvancing);
    });

    it.runIf(MEASURE)("measures refreshPanel on 3000 modules", () => {
      process.stdout.write(`progress-median-ms ${f.median}\n`);
      expect(f.median).toBeGreaterThan(0);
    });
  },
);
