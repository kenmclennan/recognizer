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

const IDS = ["app/a.py", "app/b.py", "lib/c.py"];
const TEXTS: Record<string, string> = {
  "app/a.py": "import app.b\n\n\ndef f():\n    return 1\n",
  "app/b.py": "def g():\n    return 2\n",
  "lib/c.py": "LIMIT = 42\n",
};
const hashesOf = (ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, digestOf(TEXTS[id] as string)]));
const EDITED = (ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, "0".repeat(64)]));

const scanOf = (ids: string[]) => ({
  files: ids.map((path) => ({ path, hash: digestOf(TEXTS[path] as string) })),
  modules: ids.map((id) => ({ id, kind: "module" })),
  edges: [{ from: IDS[0], to: IDS[1], kind: "depends", line: 4, names: ["X"] }],
  foreign: [],
});

const rec = (id: string, kind: string, evidence: Record<string, unknown>) => ({
  id,
  kind,
  severity: "warning",
  principle: "p",
  summary: `summary of ${kind}`,
  evidence,
});
const violation = {
  ...rec("rule-violation:a", "rule-violation", {
    modules: [IDS[0]],
    edges: [
      {
        from: IDS[0],
        to: IDS[1],
        kind: "depends",
        lines: [4],
        rules: [{ type: "level", from_level: "domain", to_level: "adapters" }],
      },
    ],
  }),
  severity: "violation",
};
const KINDS = [
  violation,
  rec("cycle:a,b", "cycle", { modules: [IDS[0], IDS[1]] }),
  rec("orphan:c", "orphan", { modules: [IDS[2]] }),
  rec("unused:c", "unused_exports", {
    modules: [IDS[2]],
    members: [{ module: IDS[2], name: "X" }],
  }),
  rec("private:a", "private_imports", {
    modules: [IDS[0]],
    members: [{ module: IDS[1], name: "n" }],
  }),
  rec("long:a", "long_function", {
    modules: [IDS[0]],
    members: [{ module: IDS[0], name: "f" }],
    measures: { lines: 34, limit: 30 },
  }),
  rec("complexity:a", "complexity", {
    modules: [IDS[0]],
    members: [{ module: IDS[0], name: "g" }],
    measures: { complexity: 13, limit: 10 },
  }),
  rec("duplication:ab", "duplication", {
    modules: [IDS[0], IDS[1]],
    members: [
      { module: IDS[0], name: "f", lines: [1, 10] },
      { module: IDS[1], name: "g", lines: [1, 10] },
    ],
  }),
];
const unknown = rec("mystery:c", "mystery", { modules: [IDS[2]] });

const findingsDoc =
  (name: string, findings: unknown[], ids: string[] = IDS, stale = false) =>
  (commit: string) =>
    JSON.stringify({
      findings_version: 1,
      sensor: { name, version: "1" },
      commit: stale ? "other" : commit,
      modified: false,
      settings: {},
      inputs: stale ? EDITED(ids) : hashesOf(ids),
      findings,
    });
const findingsFile = (name: string) =>
  `.recognizer/cache/findings/${name}.json`;

const STRUCTURE =
  "sensors:\n  structure:\n    duplication: false\n    warnings:\n      orphan: false\n      unused_exports: false\n      private_imports: false\n      long_function: false\n      complexity: false\n";
const CONFIG = `${STRUCTURE}  alpha: {}\n`;

const sources = (ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, TEXTS[id] as string]));

const ANSWERS = {
  watch_responsibilities: null,
  watch_views: null,
  "responsibilities.read": { ok: { states: {}, describedAtMs: null } },
};

const made = (
  files: LookScenario["files"] = {},
  ids: string[] = IDS,
  scan: Record<string, unknown> = scanOf(ids),
  languages: string[] = ["python"],
): LookScenario => ({
  config: CONFIG,
  answers: ANSWERS,
  files: { ...sources(ids), ...files },
  programs: {
    "recognizer-scan-typescript": scanProgram(scan, languages),
    "recognizer-sense-alpha": sensorProgram("alpha"),
  },
});

const SCENARIOS = (): Record<string, LookScenario> => ({
  kinds: made({
    [findingsFile("alpha")]: findingsDoc("alpha", [...KINDS, unknown]),
    ".recognizer/policy.yaml": "forbid:\n  - lib/** -> app/**\n",
  }),
});

const HARNESS = (recordings: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}
const recordings = ${JSON.stringify(recordings)};
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const tick = async () => { for (let i = 0; i < 20; i++) { await frame(); } };
const host = document.getElementById("content");

(async () => {
  const facts = {};
  const recording = recordings.kinds;
  const drawn = await drawRecording(host, recording, { answer: pageAnswers(recording, { views: [] }) });
  await tick();
  host.querySelector(".rail-findings").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  await tick();
  for (const head of [...host.querySelectorAll(".finding-group-head")]) {
    head.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await tick();
  }
  facts.sentences = [...host.querySelectorAll(".finding-card .finding-sentence")].map((n) => n.textContent);
  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = ReturnType<typeof JSON.parse>;

describe.skipIf(webkit === undefined)(
  "the Findings panel shows the structure sensor's declared sentences",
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

      f = await collectFacts<Facts>(HARNESS(recordings), "core-sentences");
    }, scaledTimeout(300000));

    it("shows, for each of the eight core kinds, the sentence the app used to build", () => {
      expect([...f.sentences].sort()).toEqual(
        [
          "a.py imports b.py, which the policy forbids: domain may not use adapters.",
          "a.py and b.py import each other.",
          "c.py is imported by nothing and is not an entry point; a library can list its public API in warnings.orphan.entry_points.",
          "c.py exports 1 name no other file imports: X.",
          "a.py imports 1 private name from 1 file.",
          "f is 34 lines, over the limit of 30.",
          "g has complexity 13, over the limit of 10.",
          "f in a.py repeats the structure of g in b.py (10 lines).",
          "summary of mystery",
        ].sort(),
      );
    });

    it("shows the summary for a finding whose id has no published sentence", () => {
      expect(f.sentences).toContain("summary of mystery");
    });
  },
);
