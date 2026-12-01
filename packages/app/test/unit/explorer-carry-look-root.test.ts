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

const TEXT = "def f():\n    return 1\n";
const HASH = digestOf(TEXT);
const BEFORE = ["app/hub.py", "app/a.py", "lib/c.py", "lib/d.py", "lib/e.py"];
const AFTER = ["app/hub.py", "app/a.py", "lib/e.py"];
const EXTRA = "lib/f.py";

const documentOf = (ids: string[]) => ({
  files: ids.map((path) => ({ path, hash: HASH })),
  modules: ids.map((id) => ({ id, kind: "module", members: [] })),
  edges:
    ids.length > 1
      ? [{ from: ids[0], to: ids[1], kind: "depends", line: 1, names: ["X"] }]
      : [],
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

const programOver = (current: () => string[]) => {
  return (call: Parameters<ReturnType<typeof scanProgram>>[0]) =>
    scanProgram(documentOf(current()), ["python"])(call);
};

const carryScenario = () => {
  const current = { ids: BEFORE };

  return {
    answers: { watch_views: null },
    files: Object.fromEntries(BEFORE.map((id) => [id, TEXT])),
    programs: {
      "recognizer-scan-typescript": programOver(() => current.ids),
    },
    stages: [
      { name: "before", run: async () => {} },
      {
        name: "after",
        run: async (root: Root) => {
          current.ids = AFTER;
          root.io.files.remove(`${root.repository}/lib/c.py`);
          root.io.files.remove(`${root.repository}/lib/d.py`);
          await rescan(root);
        },
      },
    ],
  };
};

const staleScenario = () => {
  const current = { ids: BEFORE };

  return {
    answers: { watch_views: null },
    changed: ["app/a.py"],
    files: Object.fromEntries(BEFORE.map((id) => [id, TEXT])),
    programs: {
      "recognizer-scan-typescript": programOver(() => current.ids),
    },
    stages: [
      { name: "first", run: async () => {} },
      {
        name: "rebuilt",
        run: async (root: Root) => {
          current.ids = [...BEFORE, EXTRA];
          root.io.files.writeFile(`${root.repository}/${EXTRA}`, TEXT);
          await rescan(root);
        },
      },
      {
        name: "committed",
        run: async (root: Root) => {
          root.io.files.writeFile(
            `${root.repository}/app/a.py`,
            "def f():\n    return 2\n",
          );
          root.repositories.commitAll(root.repository, "second");
        },
      },
      editedAfterScan("edited", {
        "lib/e.py": "def f():\n    return 3\n",
      }),
      {
        name: "newCommit",
        run: async (root: Root) => {
          await rescan(root);
        },
      },
    ],
  };
};

const HARNESS = (carry: unknown, stale: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { wireScanOf } from ${JSON.stringify(here("../test/scan-documents.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const carry = ${JSON.stringify(carry)};
const stale = ${JSON.stringify(stale)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node) => { if (!node) { throw new Error("missing node " + (window.__last || "")); } return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const host = document.getElementById("content");
const q = (selector) => { window.__last = selector; return host.querySelector(selector); };
const boxes = () => host.querySelectorAll(".box[data-id]").length;
const rows = () => [...document.querySelectorAll("#footer .message-list .msg-text")].map((n) => n.textContent);
const rescanned = async (drawn, mark) => {
  if (!q(".scan-run")) { click(q(".rail-scan")); await tick(); }
  click(q(".scan-run"));
  await tick();
  drawn.release(mark);
  for (let i = 0; i < 20; i++) { await tick(); }
};
const inOrder = (recording, base) => { const starts = recording.commands.filter((c) => c.command === "core_call" && c.args.op === "scan.start"); let n = 0; return (command, args) => command === "core_call" && args.op === "scan.start" ? starts[Math.min(n++, starts.length - 1)].reply : base(command, args); };
const facts = {};

(async () => {
  const carried = await drawRecording(host, carry, { until: "before", answer: inOrder(carry, pageAnswers(carry)) });
  await tick();
  click(q('.tree .row[data-path="app"] .reye'));
  await tick();
  click(q('.tree .row[data-path="lib"] .reye'));
  await tick();
  facts.before = boxes();
  await rescanned(carried, "after");
  facts.afterRescan = { count: boxes(), rows: rows(), canBack: !q(".view-back").disabled, canForward: !q(".view-forward").disabled };
  click(q(".view-back"));
  click(q(".view-back"));
  await tick();
  facts.backTwice = boxes();
  click(q(".view-forward"));
  click(q(".view-forward"));
  await tick();
  facts.forwardTwice = boxes();
  carried.dispose();
  host.replaceChildren();
  document.getElementById("footer").replaceChildren();

  const staleText = JSON.stringify({ schema_version: 1, description: "d", commit: "old1234", steps: [{ kind: "pick", module: "app/hub.py" }, { kind: "pick", module: "lib/gone.py" }] });
  const pages = pageAnswers(stale, { views: [{ name: "stale", text: staleText }] });
  const inner = inOrder(stale, pages);
  const answer = (command, args) => command === "core_call" && args.op === "view.scans" && args.args.commit === "old1234"
    ? { ok: { ok: true, scans: [wireScanOf({ file: stale.loaded.scans[0].file, language: stale.loaded.scans[0].language, document: stale.loaded.scans[0].document })] } }
    : inner(command, args);
  const drawn = await drawRecording(host, stale, { until: "first", answer });
  await tick();
  const scanCalls = () => drawn.sent().filter((one) => one.command === "core_call" && one.args.op === "view.scans" && one.args.args.commit === "old1234").length;
  click(q(".view-list"));
  click(q(".view-item"));
  await tick();
  const staleFirst = drawn.explorer();
  const afterOpen = { rows: rows(), scans: scanCalls() };
  await rescanned(drawn, "rebuilt");
  const staleSecond = drawn.explorer();
  const afterRebuild = { rows: rows(), scans: scanCalls(), replaced: staleSecond !== staleFirst };
  drawn.release("edited");
  await tick();
  await tick();
  await rescanned(drawn, "newCommit");
  facts.stale = { afterOpen, afterRebuild, afterNewCommit: { rows: rows(), scans: scanCalls(), replaced: drawn.explorer() !== staleSecond } };
  drawn.dispose();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "an explorer built from a carried one",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const { produced: _carried, ...carry } = await lookRoot(carryScenario());
      const { produced: _stale, ...stale } = await lookRoot(staleScenario());

      f = await collectFacts<Facts>(HARNESS(carry, stale), "explorer-carry");
    }, scaledTimeout(180000));

    it("keeps the surviving files on the canvas and says how many are gone", () => {
      expect(f.before).toBe(5);
      expect(f.afterRescan.count).toBe(3);
      expect(f.afterRescan.rows).toContain(
        "Rescanned: 2 files on the canvas are gone",
      );
    });

    it("(non-gating) compares a carried view once per commit pair and re-compares at a new scan commit", () => {
      const one = (commit: string) => expect.stringContaining(commit);

      expect(f.stale.afterOpen.rows).toHaveLength(1);
      expect(f.stale.afterOpen.scans).toBe(1);
      expect(f.stale.afterRebuild.replaced).toBe(true);
      expect(f.stale.afterRebuild.rows).toEqual(f.stale.afterOpen.rows);
      expect(f.stale.afterRebuild.scans).toBe(1);
      expect(f.stale.afterNewCommit.rows).toHaveLength(1);
      expect(f.stale.afterNewCommit.scans).toBe(2);
      expect(f.stale.afterNewCommit.rows[0]).toEqual(one("old1234"));
    });

    it("walks the same history back and forward", () => {
      expect(f.afterRescan.canBack).toBe(true);
      expect(f.afterRescan.canForward).toBe(false);
      expect(f.backTwice).toBe(2);
      expect(f.forwardTwice).toBe(3);
    });
  },
);
