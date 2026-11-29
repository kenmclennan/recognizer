import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { describerManifestText } from "../../../cli/test/support/manifest-text";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import {
  digestOf,
  type LookScenario,
  lookRoots,
  scanProgram,
} from "../look-root";

const IDS = ["p/m.py", "p/o.py", "p/n.py", "p/q.py"];
const TEXT = (id: string) => `# ${id}\ndef f():\n    return 1\n`;
const DESCRIBER = [
  "/fake-bin/recognizer-describe-fake",
  "run",
  "--model",
  "{model}",
  "{request}",
];
const SCAN = {
  files: IDS.map((path) => ({ path, hash: digestOf(TEXT(path)) })),
  modules: IDS.map((id) => ({
    id,
    kind: "module",
    members: [
      { name: "f", kind: "function", exported: true, line: 1, params: [] },
    ],
  })),
  edges: [{ from: IDS[0], to: IDS[1], kind: "depends", line: 1, names: ["f"] }],
  foreign: [],
};

const entry = (id: string, line: string, version = "v1", hash?: string) => [
  id,
  {
    line,
    source_hash: hash ?? digestOf(TEXT(id)),
    describer: DESCRIBER,
    version,
  },
];
const responsibilities = (...entries: (string | object)[][]) =>
  JSON.stringify({
    schema_version: 1,
    modules: Object.fromEntries(entries),
  });
const INITIAL = responsibilities(
  entry("p/m.py", "Current line."),
  entry("p/o.py", "Stale line.", "v0"),
  entry("p/n.py", "Other stale.", "v1", "0".repeat(64)),
);
const EDITED = responsibilities(
  entry("p/m.py", "Current line."),
  entry("p/o.py", "Stale line.", "v0"),
  entry("p/n.py", "Other stale.", "v1", "0".repeat(64)),
  entry("p/q.py", "Written elsewhere."),
);
const FILE = ".recognizer/responsibilities.json";

const describerProgram: NonNullable<LookScenario["programs"]>[string] = (
  call,
) =>
  call.args[0] === "manifest"
    ? {
        started: true,
        status: 0,
        stdout: describerManifestText("v1"),
        stderr: "",
      }
    : { started: true, status: 0, stdout: "A line.\n", stderr: "" };

const made = (
  text: string,
  stages: LookScenario["stages"] = [],
): LookScenario => ({
  config: "sensors:\n  structure: off\n",
  files: {
    ...Object.fromEntries(IDS.map((id) => [id, TEXT(id)])),
    [FILE]: text,
  },
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN, ["python"]),
    "recognizer-describe-fake": describerProgram,
  },
  stages,
});
const writing = (name: string, text: string) => ({
  name,
  run: async (root: {
    io: { files: { writeFile: (path: string, text: string) => void } };
    repository: string;
  }) => root.io.files.writeFile(`${root.repository}/${FILE}`, text),
});

const SCENARIOS = (): Record<string, LookScenario> => ({
  states: made(INITIAL),
  edited: made(INITIAL, [
    { name: "initial", run: async () => {} },
    writing("edited", EDITED),
    writing("invalid", "not json"),
  ]),
});

const HARNESS = (recordings: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
${FAKE_WORKER}
const recordings = ${JSON.stringify(recordings)};

const tick = () => new Promise((resolve) => setTimeout(resolve, 40));
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const host = document.getElementById("content");
const q = (selector) => host.querySelector(selector);
const qa = (selector) => [...host.querySelectorAll(selector)];
const cs = (node) => getComputedStyle(node);

async function open(name, until) {
  host.replaceChildren();
  const drawn = await drawRecording(host, recordings[name], until === undefined ? {} : { until });
  await tick();
  return drawn;
}

const changed = () => {
  const bridge = window.__lookBridge;
  for (const id of bridge.listening.get("responsibilities-changed") || []) bridge.callbacks.get(id)({ event: "responsibilities-changed", id, payload: null });
};

async function select(id) {
  if (!q('.tree .row[data-path="' + id + '"]')) {
    click(q('.tree .row[data-path="p"] .name'));
    await tick();
  }
  const check = q('.tree .row[data-path="' + id + '"] .reye');
  if (check.getAttribute("aria-pressed") !== "true") {
    click(check);
    await tick();
  }
  click(q('.box[data-id="' + id + '"] .box-body'));
  await tick();
  if (!q(".inspector-panel .pswitch")) {
    click(q('.selection-bar [aria-label^="Contents"]'));
    await tick();
  }
}

function snap(scope) {
  const root = scope || q(".inspector-panel");
  const row = root.querySelector(".responsibility");
  const line = row && row.querySelector(".line");
  return {
    present: !!row,
    kind: row ? row.className.replace("responsibility", "").trim() : null,
    text: row ? row.textContent : null,
    tags: row ? row.querySelectorAll(".tag").length : 0,
    lineOpacity: line ? cs(line).opacity : null,
    buttons: row ? row.querySelectorAll("button").length : 0,
    finding: row && row.querySelector(".finding") ? row.querySelector(".finding").textContent : null,
    beforeSwitch: row && root.querySelector(".itabs") ? !!(row.compareDocumentPosition(root.querySelector(".itabs")) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
    first: !!row && row.previousElementSibling === root.querySelector(".ih"),
  };
}

(async () => {
  const facts = {};
  let drawn = await open("states");

  await select("p/m.py");
  facts.current = snap();
  await select("p/q.py");
  facts.missing = snap();
  await select("p/o.py");
  facts.outOfDate = snap();
  await select("p/n.py");
  facts.other = snap();
  facts.noControls = qa(".inspector-panel button.describe, .inspector-panel .tag").length;
  drawn.dispose();

  drawn = await open("edited", "initial");
  await select("p/q.py");
  facts.beforeEdit = snap().present;
  drawn.release("edited");
  changed();
  await tick();
  facts.afterEdit = snap();
  drawn.release("invalid");
  changed();
  await tick();
  facts.invalid = snap();
  drawn.dispose();

  drawn = await open("states");
  await select("p/m.py");
  click(q('.selection-bar [aria-label^="Dependencies"]'));
  await tick();
  facts.dependenciesTab = qa(".inspector-panel .responsibility").length;
  click(q('.inspector-panel .row[data-id="p/o.py"][data-follow="uses"]').parentElement.querySelector(".follow"));
  await tick();
  for (const panel of qa(".inspector-panel")) {
    const contents = [...panel.querySelectorAll(".itabs button")].find((b) => b.textContent.startsWith("Contents"));
    if (contents) { click(contents); await tick(); }
  }
  facts.trail = qa(".inspector-panel").map((p) => ({ name: p.querySelector(".ih-name").textContent, row: snap(p).text }));

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Snap = {
  present: boolean;
  kind: string | null;
  text: string | null;
  tags: number;
  lineOpacity: string | null;
  buttons: number;
  finding: string | null;
  beforeSwitch: boolean | null;
  first: boolean;
};
type Facts = {
  current: Snap;
  missing: Snap;
  outOfDate: Snap;
  other: Snap;
  noControls: number;
  beforeEdit: boolean;
  afterEdit: Snap;
  invalid: Snap;
  dependenciesTab: number;
  trail: { name: string; row: string | null }[];
};

describe.skipIf(webkit === undefined)("the responsibility row", () => {
  let facts: Facts;

  beforeAll(async () => {
    const named = await lookRoots(SCENARIOS());
    const recordings = Object.fromEntries(
      Object.entries(named).map(([name, { produced: _, ...one }]) => [
        name,
        one,
      ]),
    );

    facts = await collectFacts<Facts>(HARNESS(recordings), "responsibility");
  }, scaledTimeout(240000));

  it("shows a current line alone under the name and above the tabs", () => {
    expect(facts.current.kind).toBe("current");
    expect(facts.current.text).toBe("Current line.");
    expect(facts.current.tags).toBe(0);
    expect(facts.current.buttons).toBe(0);
    expect(facts.current.lineOpacity).toBe("1");
    expect(facts.current.beforeSwitch).toBe(true);
    expect(facts.current.first).toBe(true);
  });

  it("shows a line out of date only by version undimmed with no tag and no button", () => {
    expect(facts.outOfDate.kind).toBe("out-of-date");
    expect(facts.outOfDate.text).toBe("Stale line.");
    expect(facts.outOfDate.tags).toBe(0);
    expect(facts.outOfDate.buttons).toBe(0);
    expect(facts.outOfDate.lineOpacity).toBe("1");
    expect(facts.outOfDate.beforeSwitch).toBe(true);
    expect(facts.other.kind).toBe("out-of-date");
    expect(facts.other.text).toBe("");
    expect(facts.other.buttons).toBe(0);
  });

  it("shows no text and no button when a module has no line", () => {
    expect(facts.missing.present).toBe(false);
    expect(facts.missing.text).toBeNull();
    expect(facts.missing.buttons).toBe(0);
  });

  it("offers nothing that describes", () => {
    expect(facts.noControls).toBe(0);
  });

  it("updates when the files change and reports invalid files as unknown", () => {
    expect(facts.beforeEdit).toBe(false);
    expect(facts.afterEdit.kind).toBe("current");
    expect(facts.afterEdit.text).toBe("Written elsewhere.");
    expect(facts.invalid.kind).toBe("unknown");
    expect(facts.invalid.text).toMatch(/^Responsibility unknown: /);
    expect(facts.invalid.buttons).toBe(0);
  });

  it("stays in the header on the Dependencies tab", () => {
    expect(facts.dependenciesTab).toBe(1);
  });

  it("appears in each panel of a trail for that panel's module", () => {
    expect(facts.trail).toEqual([
      { name: "m.py", row: "Current line." },
      { name: "o.py", row: "Stale line." },
    ]);
  });
});
