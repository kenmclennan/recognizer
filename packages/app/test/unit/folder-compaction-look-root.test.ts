import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { digestOf, lookRoot, scanProgram } from "../look-root";

const IDS = [
  "core/data/src/main/kotlin/com/example/A.kt",
  "core/data/src/main/kotlin/com/example/B.kt",
  "core/api/Api.kt",
  "core/api/x/y/Z.kt",
];
const TEXT = "class A\n";

const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT) })),
  modules: IDS.map((id) => ({
    id,
    kind: "module",
    language: "kotlin",
    members: [],
  })),
  edges: [],
  foreign: [],
};

const scenario = () => ({
  config: "sensors:\n  structure:\n    warnings:\n      complexity: false\n",
  answers: { watch_views: null },
  files: Object.fromEntries(IDS.map((id) => [id, TEXT])),
  programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["kotlin"]) },
});

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const recording = ${JSON.stringify(recording)};

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 6; i++) { await frame(); } };
const click = (node, what = "node") => { if (!node) throw new Error("missing " + what); return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const commit = recording.loaded.scans[0].document.commit;
const viewText = (steps) => JSON.stringify({ schema_version: 1, description: "d", commit, steps }, null, 2) + "\\n";

async function mount(files) {
  host.replaceChildren();
  const views = Object.entries(files).map(([name, text]) => ({ name, text }));
  const drawn = await drawRecording(host, recording, { answer: pageAnswers(recording, { views }) });
  await tick();
  const q = (selector) => host.querySelector(selector);
  const all = (selector) => [...host.querySelectorAll(selector)];
  const lastCurrent = () => drawn.sent().filter((c) => c.command === "publish_window_state").map((c) => c.args.state).pop();
  const frames = () => all(".frame").map((n) => [n.dataset.path, n.querySelector("text").textContent.replace(/ \\d+ of \\d+$/, "")]);
  const rows = () => all(".tree .row.folder").map((n) => [n.dataset.path, n.querySelector(".name").textContent]);
  const boxes = () => all(".box").map((n) => [n.dataset.id, n.dataset.kind, n.querySelector(".name").textContent]);
  return { drawn, q, all, lastCurrent, frames, rows, boxes };
}

const facts = {};

(async () => {
  const one = await mount({});
  click(one.q('.tree .row[data-path="core"] .reye'), "core eye");
  await tick();
  click(one.q('.tree .row[data-path="core"] .name'), "core");
  await tick();
  click(one.q('.tree .row[data-path="core/api"] .name'), "core/api");
  await tick();
  facts.drawn = { frames: one.frames(), rows: one.rows(), boxes: one.boxes().length };

  click(one.q('.frame-label[data-kind="folder"][data-id="core/data/src/main/kotlin/com/example"]'), "example frame");
  await tick();
  key("z");
  await tick();
  facts.folded = { current: one.lastCurrent().folded, boxes: one.boxes() };
  key("z");
  await tick();
  key("f");
  await tick();
  facts.focused = { focus: one.lastCurrent().focus, boxes: one.boxes().map((b) => b[0]), frames: one.frames().map((f) => f[0]) };
  one.drawn.dispose();

  const view = await mount({
    inner: viewText([
      { kind: "pick", module: "core/data/src/main/kotlin/com/example/A.kt" },
      { kind: "fold", folder: "core/data/src/main" },
    ]),
  });
  click(view.q(".view-list"), "view list");
  click(view.q(".view-item"), "view item");
  await tick();
  facts.savedView = { folded: view.lastCurrent().folded, boxes: view.boxes() };
  view.drawn.dispose();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "compacted folders in the explorer",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const { produced: _produced, ...recording } = await lookRoot(scenario());

      f = await collectFacts<Facts>(
        HARNESS(recording),
        "folder-compaction-look",
      );
    }, scaledTimeout(180000));

    it("draws one frame per compacted chain, labelled with the joined path", () => {
      expect(f.drawn.frames).toEqual([
        ["core", "core/"],
        ["core/api", "api/"],
        [
          "core/data/src/main/kotlin/com/example",
          "data/src/main/kotlin/com/example/",
        ],
        ["core/api/x/y", "x/y/"],
      ]);
      expect(f.drawn.boxes).toBe(4);
    });

    it("lists one tree row per compacted chain and none for an inner folder", () => {
      expect(f.drawn.rows.map((row: string[]) => row[0]).sort()).toEqual([
        "core",
        "core/api",
        "core/api/x/y",
        "core/data/src/main/kotlin/com/example",
      ]);
      expect(
        f.drawn.rows.find((row: string[]) => row[0].endsWith("example"))?.[1],
      ).toBe("data/src/main/kotlin/com/example/");
    });

    it("folds a compacted frame into one box with the joined label", () => {
      expect(f.folded.current).toEqual([
        "core/data/src/main/kotlin/com/example",
      ]);
      expect(
        f.folded.boxes.find((box: string[]) => box[1] === "folder"),
      ).toEqual([
        "core/data/src/main/kotlin/com/example",
        "folder",
        "data/src/main/kotlin/com/example/",
      ]);
    });

    it("focuses a compacted frame down to its modules", () => {
      expect(f.focused.focus).toBe("core/data/src/main/kotlin/com/example");
      expect(f.focused.boxes).toEqual([
        "core/data/src/main/kotlin/com/example/A.kt",
        "core/data/src/main/kotlin/com/example/B.kt",
      ]);
      expect(f.focused.frames).toEqual([
        "core/data/src/main/kotlin/com/example",
      ]);
    });

    it("opens a saved view naming an inner folder with the compacted folder folded", () => {
      expect(f.savedView.folded).toEqual([
        "core/data/src/main/kotlin/com/example",
      ]);
    });
  },
);
