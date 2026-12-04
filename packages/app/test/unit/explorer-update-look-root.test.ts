import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import type { Program } from "../../../cli/test/support/index";
import { sensorProgram } from "../../../cli/test/support/index";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import type { ScanReport } from "../../src/scan-report";
import { coreReply } from "../../src/scan-source";
import { untilHolds } from "../app-harness";
import { digestOf, type LookStage, lookRoot, scanProgram } from "../look-root";

type Root = Parameters<LookStage["run"]>[0];

const installed = JSON.parse(
  readFileSync(
    here("../../../schema/overlay-examples/valid/crap.json"),
    "utf8",
  ),
);
const TEXT = "NAME = 1\n";
const HASH = digestOf(TEXT);
const IDS = ["app/risk.py", "src/other.py", "lib/none.py"];
const INPUTS = Object.fromEntries(IDS.map((id) => [id, HASH]));

const style = {
  id: "style:c",
  kind: "style",
  severity: "warning",
  principle: "name-your-constants",
  summary: "magic numbers",
  evidence: { modules: [IDS[2]] },
};

const documentOf = (ids: string[]) => ({
  files: ids.map((path) => ({ path, hash: HASH })),
  modules: ids.map((id) => ({ id, kind: "module", members: [] })),
  edges: [{ from: IDS[0], to: IDS[1], kind: "depends", line: 1, names: ["X"] }],
  foreign: [],
});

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

const overlayText = (commit: string) =>
  JSON.stringify({ ...installed, commit, inputs: INPUTS });

const findingsText = (commit: string) =>
  JSON.stringify({
    findings_version: 2,
    sensor: { name: "crap", version: "0.1.72" },
    commit,
    modified: false,
    settings: {},
    inputs: INPUTS,
    findings: [style],
    reported_at: "2026-03-01T12:00:00.000Z",
    stopped: { measured: 2, total: 5 },
    partial: { measured: 2, total: 5 },
  });

const FINDINGS = ".recognizer/cache/findings/crap.json";
const OVERLAY = ".recognizer/cache/overlays/crap.json";

const landing = (landed: { value: boolean }) => async (root: Root) => {
  const report = coreReply<ScanReport>(
    await root.service.call("structure.read", {
      repository: root.repository,
    }),
  );
  const document = JSON.parse(
    root.io.files.readFile(
      `${root.repository}/.recognizer/cache/${report.scans[0]?.file}`,
    ),
  ) as { commit: string };
  const { commit } = document;

  landed.value = true;
  root.io.files.writeFile(`${root.repository}/${OVERLAY}`, overlayText(commit));
};

const crapSensor = (landed: { value: boolean }): Program => {
  const base = sensorProgram("crap");

  return (call) => {
    if (call.args[0] !== "run" || !landed.value) {
      return base(call);
    }

    const at = (flag: string) => call.args[call.args.indexOf(flag) + 1] ?? "";

    call.files.writeFile(at("--output"), findingsText(at("--commit")));

    return { started: true, status: 0, stdout: "", stderr: "" };
  };
};

const scenario = (
  ids: string[],
  stages: LookStage[],
  landed: { value: boolean },
  extra: Record<string, (commit: string) => string> = {},
) => ({
  config:
    "sensors:\n  structure:\n    warnings:\n      complexity: false\n  crap: {}\n",
  answers: { watch_views: null },
  files: { ...Object.fromEntries(ids.map((id) => [id, TEXT])), ...extra },
  programs: {
    "recognizer-scan-typescript": scanProgram(documentOf(ids), ["python"]),
    "recognizer-sense-crap": crapSensor(landed),
  },
  stages,
});

const updateScenario = () => {
  const landed = { value: false };

  return scenario(
    IDS,
    [
      { name: "before", run: async () => {} },
      {
        name: "after",
        run: async (root: Root) => {
          await landing(landed)(root);
          await rescan(root);
        },
      },
    ],
    landed,
  );
};

const freshScenario = () =>
  scenario(
    IDS,
    [{ name: "first", run: async () => {} }],
    { value: true },
    {
      [OVERLAY]: overlayText,
      [FINDINGS]: findingsText,
    },
  );

const rebuildScenario = () =>
  scenario(IDS.slice(0, 2), [{ name: "first", run: async () => {} }], {
    value: false,
  });

const HARNESS = (update: unknown, fresh: unknown, rebuild: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const update = ${JSON.stringify(update)};
const fresh = ${JSON.stringify(fresh)};
const rebuild = ${JSON.stringify(rebuild)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => { if (!node) { throw new Error("missing node " + (window.__last || "")); } return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const host = document.getElementById("content");
const q = (selector) => { window.__last = selector; return host.querySelector(selector); };
const qa = (selector) => [...host.querySelectorAll(selector)];
const facts = {};

const inOrder = (recording, base) => { const starts = recording.commands.filter((c) => c.command === "core_call" && c.args.op === "scan.start"); let n = 0; return (command, args) => command === "core_call" && args.op === "scan.start" ? starts[Math.min(n++, starts.length - 1)].reply : base(command, args); };
const panBy = (dx, dy) => q(".stage").dispatchEvent(new WheelEvent("wheel", { deltaX: -dx, deltaY: -dy, bubbles: true, cancelable: true }));
const shown = () => ({
  canvas: q(".canvas"),
  transform: q(".world").getAttribute("transform"),
  badge: [q(".rail-findings .rail-count"), q(".findings-line")].map((n) => (n === null ? null : n.textContent)).join("|"),
  metrics: qa(".metric-row:not(.disabled)").map((r) => r.dataset.metric).filter((key) => !key.startsWith("structure/")),
});
const notesOf = () => qa(".metric-note").map((n) => n.textContent);
const reset = () => { host.replaceChildren(); document.getElementById("footer").replaceChildren(); };

(async () => {
  const drawn = await drawRecording(host, update, { until: "before", answer: inOrder(update, pageAnswers(update)) });
  await tick();
  for (const folder of ["app", "src", "lib"]) {
    click(q('.tree .row[data-path="' + folder + '"] .reye'));
    await tick();
  }
  panBy(37, 21);
  await tick();
  click(q('.box[data-id="app/risk.py"]'));
  await tick();
  click(q(".metrics-toggle"));
  click(q(".rail-findings"));
  await tick();

  const explorer = drawn.explorer();
  const before = shown();
  const beforeCarry = explorer.carry();
  const beforeSelection = JSON.stringify(beforeCarry.snapshot.selection);

  if (!q(".scan-run")) { click(q(".rail-scan")); await tick(); }
  click(q(".scan-run"));
  await tick();
  drawn.release("after");
  for (let i = 0; i < 20; i++) { await tick(); }

  const after = shown();
  const afterCarry = explorer.carry();
  facts.inPlace = {
    sameExplorer: drawn.explorer() === explorer,
    sameCanvas: before.canvas === after.canvas,
    sameTransform: before.transform === after.transform,
    transformIsPanned: before.transform !== "translate(0 0) scale(1)",
    selection: beforeSelection === JSON.stringify(afterCarry.snapshot.selection) && beforeSelection !== "null",
    leftPanel: [beforeCarry.leftPanel, afterCarry.leftPanel],
    sameHistory: beforeCarry.history === afterCarry.history,
    badge: [before.badge, after.badge],
    metrics: [before.metrics, after.metrics],
  };

  const updatedNotes = notesOf();
  const camera = explorer.carry().camera;
  drawn.dispose();
  reset();

  const freshDrawn = await drawRecording(host, fresh, { answer: pageAnswers(fresh) });
  await tick();
  click(q(".metrics-toggle"));
  await tick();
  facts.notes = { updated: updatedNotes, fresh: notesOf() };
  freshDrawn.dispose();
  reset();

  const rebuilt = await drawRecording(host, rebuild, { answer: pageAnswers(rebuild), carried: { ...afterCarry, camera } });
  await tick();
  facts.rebuilt = { transform: q(".world").getAttribute("transform"), wanted: afterCarry.camera === null ? null : "translate(" + afterCarry.camera.x + " " + afterCarry.camera.y + ") scale(" + afterCarry.camera.k + ")" };
  rebuilt.dispose();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)("an explorer updated in place", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _update, ...update } = await lookRoot(updateScenario());
    const { produced: _fresh, ...fresh } = await lookRoot(freshScenario());
    const { produced: _rebuild, ...rebuild } = await lookRoot(
      rebuildScenario(),
    );

    f = await collectFacts<Facts>(
      HARNESS(update, fresh, rebuild),
      "explorer-update",
    );
  }, scaledTimeout(180000));

  it("keeps the canvas, its camera, the selection and the left panel", () => {
    expect(f.inPlace.sameCanvas).toBe(true);
    expect(f.inPlace.transformIsPanned).toBe(true);
    expect(f.inPlace.sameTransform).toBe(true);
    expect(f.inPlace.selection).toBe(true);
    expect(f.inPlace.leftPanel[0]).toBe("findings");
    expect(f.inPlace.leftPanel[1]).toBe("findings");
    expect(f.inPlace.sameHistory).toBe(true);
  });

  it("shows the new findings and overlay values", () => {
    expect(f.inPlace.badge[1]).not.toBe(f.inPlace.badge[0]);
    expect(f.inPlace.metrics[0]).toHaveLength(0);
    expect(f.inPlace.metrics[1].length).toBeGreaterThan(0);
  });

  it("keeps the Metrics notes a sensor landing shows on a fresh open", () => {
    expect(f.notes.fresh.some((t: string) => t.startsWith("Partial:"))).toBe(
      true,
    );
    expect(f.notes.updated).toEqual(f.notes.fresh);
  });

  it("starts a rebuilt canvas at the carried camera", () => {
    expect(f.rebuilt.wanted).not.toBeNull();
    expect(f.rebuilt.transform).toBe(f.rebuilt.wanted);
  });
});
