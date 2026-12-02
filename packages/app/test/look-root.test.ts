import { registrationFileName } from "@recognizer/core";
import { beforeAll, describe, expect, it } from "vitest";
import REASONS from "../../../fixtures/sensor-reasons/states.json";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { REGISTRY_FOLDER } from "../../cli/test/registered-plugins";
import { committedScan, sensorProgram } from "../../cli/test/support/index";
import { collectFacts, FAKE_WORKER, here, webkit } from "../src/look-page";
import { untilHolds } from "./app-harness";
import { answerFor, reviveLoaded } from "./look-recording";
import {
  digestOf,
  editedAfterScan,
  failingProgram,
  Gate,
  heldProgram,
  type LookScenario,
  lookRoot,
  lookRoots,
  scanProgram,
} from "./look-root";

const SHAPE = `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message); });
import { invoke } from "@tauri-apps/api/core";
import { until } from ${JSON.stringify(here("../test/look-until.ts"))};
import { installRecording, settle } from ${JSON.stringify(here("../test/look-draw.ts"))};
${FAKE_WORKER}
`;

function harness(recording: unknown): string {
  return `${SHAPE}
const recording = ${JSON.stringify(recording)};
const encode = (value) => btoa(unescape(encodeURIComponent(JSON.stringify(value))));

(async () => {
  installRecording(recording);

  const refused = await invoke("nonesuch", { a: 1 }).then(() => null, (error) => String(error.message ?? error));
  const served = await invoke("core_call", { op: "nonesuch.op", args: {} });

  document.getElementById("out").textContent = encode({ refused, served });
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message); });
`;
}

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const HASH = "1".repeat(64);

const documentOf = (ids: string[]) => ({
  commit: COMMIT,
  modified: false,
  files: ids.map((id) => ({ path: id, hash: HASH })),
  modules: ids.map((id) => ({ id, kind: "module" })),
  edges: [],
  foreign: [],
});

const DEFAULT_REPOSITORY_FILES: Record<string, string> = {
  "api/package.json": JSON.stringify({ name: "@sample/api", type: "module" }),
  "api/src/a.ts": "export const a = 1;\n",
  "package.json": JSON.stringify({ private: true, workspaces: ["api"] }),
};

const CRAP_ONLY = "sensors:\n  crap: {}\n";
const OVERLAY_PATH = ".recognizer/cache/overlays/crap.json";
const OVERLAY = JSON.stringify({
  overlay_version: 1,
  commit: COMMIT,
  inputs: { "app/one.py": HASH },
  modified: false,
  producer: { name: "crap", version: "0.1.0" },
  metrics: [
    { name: "complexity", type: "count", granularity: "member", bad: "high" },
  ],
  values: { complexity: {} },
});

type Root = Parameters<NonNullable<LookScenario["warm"]>>[0];

const settled = async (
  root: { service: Parameters<typeof untilHolds>[0] },
  promise: Promise<unknown>,
  limitMs = 600_000,
  label = "the call to settle",
) => {
  let done = false;

  void promise.then(() => {
    done = true;
  });
  await untilHolds(
    root.service,
    () => (done ? true : undefined),
    limitMs,
    label,
  );
};

const unregisteredAfter = {
  stages: [
    {
      name: "first",
      run: async (root: Root) => {
        let count = 0;
        let reading = false;

        await untilHolds(
          root.service,
          () => {
            if (!reading) {
              reading = true;
              void root.view.rows().then((rows) => {
                count = rows.length;
                reading = false;
              });
            }

            return count === 3 ? true : undefined;
          },
          60_000,
          "the rows to reach 3",
        );
      },
    },
    {
      name: "second",
      run: async (root: Root) => {
        const events = () =>
          root.lines.filter((line) => typeof line.id !== "number").length;
        const before = events();

        root.io.files.remove(
          `${REGISTRY_FOLDER}/${registrationFileName("sensor", "mutation")}`,
        );
        root.io.files.writeFile(
          `${root.repository}/.recognizer/config.yaml`,
          CRAP_ONLY,
        );

        await untilHolds(
          root.service,
          () => (events() === before ? undefined : true),
          60_000,
          "an unnumbered line",
        );
      },
    },
  ],
};

type GapFacts = { reached: boolean; text: string };

const gapsDraw = (
  op: string,
) => `const GAP = { id: "crap", line: "crap needs coverage", needs: ["coverage"] };
  const drawn = await drawRecording(host, recording, {
    claimed: recording.events.map((e) => e.stream).filter(Boolean),
    answer: (command, args) =>
      command === "core_call" && args.op === ${JSON.stringify(op)} && (args.op !== "scan.plan" || args.args.mode === "rescan")
        ? { unavailable: { kind: "gaps", gaps: [GAP] } }
        : undefined,
  });
  await tick();
  const bridge = window.__lookBridge;
  for (const id of bridge.listening.get("rescan") ?? []) bridge.callbacks.get(id)?.({ event: "rescan", id, payload: null });
  for (let i = 0; i < 8; i += 1) await tick();
  facts.reached = drawn.sent().some((one) => one.command === "core_call" && one.args.op === ${JSON.stringify(op)} && (one.args.op !== "scan.plan" || one.args.args.mode === "rescan"));
  facts.text = document.querySelector(".window").textContent;
  drawn.dispose();`;

function pageHarness(recording: unknown, body: string): string {
  return `${SHAPE}
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
const recording = ${JSON.stringify(recording)};
const tick = () => settle();
const host = document.getElementById("content");
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const unregistered = () => 1 - host.querySelectorAll('.scan-row[data-sensor="mutation"]').length;
const encode = (value) => btoa(unescape(encodeURIComponent(JSON.stringify(value))));

(async () => {
  const facts = {};
  ${body}
  document.getElementById("out").textContent = encode(facts);
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;
}

function replayHarness(recording: unknown, body: string): string {
  return `${SHAPE}
const recording = ${JSON.stringify(recording)};
const encode = (value) => btoa(unescape(encodeURIComponent(JSON.stringify(value))));
const dbg = () => JSON.parse(window.__lookDbg());

(async () => {
  const facts = {};
  ${body}
  document.getElementById("out").textContent = encode(facts);
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;
}

const REPLAY = (events: unknown[], commands: unknown[] = []) => ({
  loaded: {},
  commands,
  events,
  answers: { "other.op": { ok: 1 } },
});

describe("the look root", () => {
  it(
    "a recording rebuilds the Loaded the loader produced",
    async () => {
      const recording = await lookRoot();
      const revived = reviveLoaded(recording.loaded);

      expect(recording.produced.modules.length).toBeGreaterThan(0);
      expect(revived.modules).toEqual(recording.produced.modules);
      expect(JSON.parse(JSON.stringify(revived.findings))).toEqual(
        JSON.parse(JSON.stringify(recording.produced.findings)),
      );
      expect(revived.repository.files.map(({ path }) => path)).toEqual(
        recording.produced.repository.files.map(({ path }) => path),
      );
    },
    scaledTimeout(180000),
  );

  it(
    "a scenario's files and programs shape the recording",
    async () => {
      const recording = await lookRoot({
        files: { [OVERLAY_PATH]: OVERLAY },
        programs: {
          "recognizer-scan-typescript": scanProgram(
            documentOf(["app/one.py", "app/two.py"]),
          ),
        },
      });
      const ids = recording.produced.modules;

      expect(ids.length).toBeGreaterThan(0);
      expect([...ids].sort()).toEqual(["app/one.py", "app/two.py"]);
      expect(
        (recording.produced.overlays ?? []).map(({ name }) => name),
      ).toContain("crap");
    },
    scaledTimeout(180000),
  );

  it(
    "several named recordings are independent",
    async () => {
      const named = await lookRoots({
        first: {
          programs: {
            "recognizer-scan-typescript": scanProgram(documentOf(["a/x.py"])),
          },
        },
        second: {
          programs: {
            "recognizer-scan-typescript": scanProgram(documentOf(["b/y.py"])),
          },
        },
      });

      expect(named.first?.produced.modules).toEqual(["a/x.py"]);
      expect(named.second?.produced.modules).toEqual(["b/y.py"]);
    },
    scaledTimeout(180000),
  );

  it(
    "a mark scopes events and replies",
    async () => {
      const recording = await lookRoot(unregisteredAfter);
      const marks = recording.marks as Record<string, number>;
      const changing = recording.commands.filter((one) => {
        const same = recording.commands.filter(
          (other) =>
            other.command === one.command &&
            JSON.stringify(other.args) === JSON.stringify(one.args),
        );

        return (
          same.some((other) => (other.at ?? 0) <= (marks.first as number)) &&
          same.some(
            (other) =>
              JSON.stringify(other.reply) !== JSON.stringify(same[0]?.reply),
          )
        );
      });

      expect(marks.first).toBeLessThan(marks.second as number);
      expect(changing.length).toBeGreaterThan(0);

      const one = changing[0] as (typeof changing)[number];
      const earlier = answerFor(recording, one.command, one.args, marks.first);
      const later = answerFor(recording, one.command, one.args);

      expect(JSON.stringify(earlier)).not.toEqual(JSON.stringify(later));
    },
    scaledTimeout(180000),
  );

  it(
    "the chosen scan origin is answered to adopt_scan",
    async () => {
      const chosen = { branch: "feature", commit: "def5678" };
      const set = await lookRoot({ origin: chosen });
      const unset = await lookRoot();
      const adopted = (recording: typeof set) =>
        recording.commands.find(({ command }) => command === "adopt_scan")
          ?.reply;

      expect(adopted(set)).toEqual(chosen);
      expect(adopted(unset)).toEqual({ branch: "main", commit: "abc" });
    },
    scaledTimeout(180000),
  );

  const TALLY_ONLY = "sensors:\n  tally: {}\n";

  const runTally = (program: ReturnType<typeof sensorProgram>) =>
    lookRoot({
      config: TALLY_ONLY,
      ticks: { ticked: ["tally"] },
      armed: ["tally"],
      programs: { "recognizer-sense-tally": program },
      stages: [
        {
          name: "ran",
          run: async (root) => {
            const host = await untilHolds(
              root.service,
              () => root.view.explorer()?.host,
            );

            await settled(root, host.run(null));
          },
        },
      ],
    });

  type Ended = { state: string; failure: { reason: string } | null };

  const endedTally = (events: unknown[]): Ended[] =>
    events.flatMap((one) => {
      const plugins =
        (
          one as {
            state?: { run?: { plugins?: (Ended & { name: string })[] } | null };
          }
        ).state?.run?.plugins ?? [];

      return plugins.filter(({ name }) => name === "tally");
    });

  it(
    "a failing program ends the run failed with the diagnosis as its reason",
    async () => {
      const diagnosis = REASONS["crap-no-coverage"];
      const recording = await runTally(
        failingProgram(sensorProgram("tally"), diagnosis),
      );
      const ended = endedTally(recording.events);

      expect(ended.length).toBeGreaterThan(0);
      expect(ended[ended.length - 1]?.state).toBe("failed");
      expect(ended[ended.length - 1]?.failure?.reason).toBe(diagnosis.line);
    },
    scaledTimeout(180000),
  );

  it(
    "a failing program with no diagnosis still ends failed",
    async () => {
      const recording = await runTally(failingProgram(sensorProgram("tally")));
      const ended = endedTally(recording.events);

      expect(ended.length).toBeGreaterThan(0);
      expect(ended[ended.length - 1]?.state).toBe("failed");
      expect(ended[ended.length - 1]?.failure?.reason).not.toBe("");
    },
    scaledTimeout(180000),
  );

  const failedScan = async () => {
    const state = {
      failing: false,
      began: false,
      before: [] as string[],
      after: [] as string[],
    };
    const scanner = scanProgram({
      ...documentOf(["app/one.py"]),
      files: [
        { path: "app/one.py", hash: HASH },
        ...Object.entries(DEFAULT_REPOSITORY_FILES).map(([path, text]) => ({
          path,
          hash: digestOf(text),
        })),
      ],
    });
    const recording = await lookRoot({
      changed: ["app/one.py"],
      programs: {
        "recognizer-scan-typescript": (call) => {
          if (call.args[0] === "run" && state.failing) {
            state.began = true;

            return {
              started: true,
              status: 1,
              stdout: "",
              stderr: "toolchain removed",
            };
          }

          return scanner(call);
        },
      },
      stages: [
        {
          name: "failed",
          run: async (root) => {
            const host = await untilHolds(
              root.service,
              () => root.view.explorer()?.host,
            );

            const changed = () =>
              host.scan().changes.files.map(({ path }) => path);

            state.failing = true;
            root.io.files.writeFile(
              `${root.repository}/app/one.py`,
              "export const changed = 1;\n",
            );

            await root.service.call("changes.take", {
              repository: root.repository,
              window: "w-1",
            });
            await root.service.call("changes.adopt", {
              repository: root.repository,
              window: "w-1",
            });
            await untilHolds(root.service, () =>
              changed().length > 0 ? true : undefined,
            );
            state.before = changed();
            await settled(root, host.run(null));

            state.after = changed();
          },
        },
      ],
    });

    return { recording, state };
  };

  const runsOf = (events: unknown[]) =>
    events.flatMap((one) => {
      const run = (
        one as {
          state?: { run?: { failure?: { sensor: string } | null } | null };
        }
      ).state?.run;

      return run === undefined || run === null ? [] : [run];
    });

  it(
    "a failed structural scan is labelled as a scan failure",
    async () => {
      const { recording, state } = await failedScan();
      const runs = runsOf(recording.events);
      const failures = runs.flatMap(({ failure }) =>
        failure === undefined || failure === null ? [] : [failure.sensor],
      );

      expect(state.began).toBe(true);
      expect(runs.length).toBeGreaterThan(0);
      expect(failures.length).toBeGreaterThan(0);
      expect(failures[failures.length - 1]).toBe("scan");
    },
    scaledTimeout(180000),
  );

  it(
    "a failed scan on open leaves the cached scan on screen",
    async () => {
      const cached: Record<string, unknown> = {
        ...committedScan(),
        commit: "f".repeat(40),
        modified: false,
      };
      const cachePath = ".recognizer/cache/scan.typescript.json";
      const state = { existed: false, began: false, failed: false };
      const scanner = scanProgram(documentOf(["app/one.py"]));
      const recording = await lookRoot({
        files: { [cachePath]: JSON.stringify(cached) },
        ticks: {
          describe: false,
          analysis: true,
          sensors: true,
          ticked: null,
          remembered: false,
        },
        programs: {
          "recognizer-scan-typescript": (call) => {
            if (call.args[0] === "run") {
              state.began = true;
            }

            return failingProgram(scanner, undefined, "scanner broke")(call);
          },
        },
        stages: [
          {
            name: "after-open",
            run: async (root) => {
              state.existed = root.io.files.exists(
                `${root.repository}/${cachePath}`,
              );
              state.failed = (root.lines as Record<string, unknown>[]).some(
                (line) =>
                  (line.outcome as { status?: string } | undefined)?.status ===
                  "failed",
              );
            },
          },
        ],
      });
      const cachedIds = (cached.modules as { id: string }[]).map(
        ({ id }) => id,
      );

      expect(state.began).toBe(true);
      expect(state.failed).toBe(true);
      expect(state.existed).toBe(true);
      expect(recording.produced.modules.length).toBeGreaterThan(0);
      expect([...recording.produced.modules].sort()).toEqual(
        [...cachedIds].sort(),
      );
    },
    scaledTimeout(180000),
  );

  it(
    "a failed structural scan leaves the changed file out of date",
    async () => {
      const { state } = await failedScan();

      expect(state.began).toBe(true);
      expect(state.before).toContain("app/one.py");
      expect(state.after).toEqual(state.before);
    },
    scaledTimeout(180000),
  );

  it(
    "a failed structural scan draws the Structural analysis row out of date",
    async () => {
      const { recording } = await failedScan();
      const { produced: _held, ...plain } = recording;
      const drawn = (await collectFacts(
        pageHarness(
          plain,
          `await drawRecording(host, recording, { claimed: recording.events.map((e) => e.stream).filter(Boolean) });
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 8; i += 1) await tick();
  const row = host.querySelector('.scan-row[data-sensor="structure"]');
  facts.row = row === null ? null : {
    state: row.dataset.state,
    text: row.querySelector(".scan-state-text")?.textContent ?? null,
    tone: row.querySelector(".scan-state")?.className ?? null,
  };`,
        ),
        "look-root-failed-scan-analysis-row",
      )) as {
        row: { state: string; text: string | null; tone: string | null } | null;
      };

      expect(drawn.row).not.toBeNull();
      expect(drawn.row?.state).not.toBe("never-run");
      expect(drawn.row?.state).toBe("out-of-date");
      expect(drawn.row?.text).toBe("1 file out of date");
      expect(drawn.row?.tone).not.toContain("ok");
    },
    scaledTimeout(180000),
  );

  it(
    "a failed structural scan draws an update button and the failure",
    async () => {
      const { recording } = await failedScan();
      const { produced: _held, ...plain } = recording;
      const drawn = (await collectFacts(
        pageHarness(
          plain,
          `await drawRecording(host, recording, { claimed: recording.events.map((e) => e.stream).filter(Boolean) });
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 8; i += 1) await tick();
  facts.button = host.querySelector(".scan-run")?.textContent ?? null;
  facts.window = document.querySelector(".window").textContent;`,
        ),
        "look-root-failed-scan",
      )) as { button: string | null; window: string };

      expect(drawn.button).toBe("Update 1 file");
      expect(drawn.window).toContain("Scan failed");
    },
    scaledTimeout(180000),
  );

  it(
    "a failed structural scan draws the Structural analysis row out of date",
    async () => {
      const { recording } = await failedScan();
      const { produced: _held, ...plain } = recording;
      const drawn = (await collectFacts(
        pageHarness(
          plain,
          `await drawRecording(host, recording, { claimed: recording.events.map((e) => e.stream).filter(Boolean) });
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 8; i += 1) await tick();
  const row = host.querySelector('.scan-row[data-sensor="structure"]');
  facts.row = row === null ? null : {
    state: row.dataset.state,
    text: row.querySelector(".scan-state-text")?.textContent ?? null,
    tone: row.querySelector(".scan-state")?.className ?? null,
  };`,
        ),
        "look-root-failed-scan-analysis-row",
      )) as {
        row: { state: string; text: string | null; tone: string | null } | null;
      };

      expect(drawn.row).not.toBeNull();
      expect(drawn.row?.state).not.toBe("never-run");
      expect(drawn.row?.state).toBe("out-of-date");
      expect(drawn.row?.text).toBe("1 file out of date");
      expect(drawn.row?.tone).not.toContain("ok");
    },
    scaledTimeout(180000),
  );

  it(
    "opening the Scan panel asks the service to re-read the installed sensors, closing it does not",
    async () => {
      const recording = await lookRoot();
      const { produced: _held, ...plain } = recording;
      const counted = (await collectFacts(
        pageHarness(
          plain,
          `const drawn = await drawRecording(host, recording, { claimed: recording.events.map((e) => e.stream).filter(Boolean) });
  const rereads = () => drawn.sent().filter((one) => one.command === "core_call" && one.args.op === "repository.reread").length;
  await tick();
  facts.idle = rereads();
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 4; i += 1) await tick();
  facts.opened = rereads();
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 4; i += 1) await tick();
  facts.closed = rereads();
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 4; i += 1) await tick();
  facts.reopened = rereads();
  drawn.dispose();`,
        ),
        "look-root-scan-panel-reread",
      )) as { idle: number; opened: number; closed: number; reopened: number };

      expect(counted).toEqual({ idle: 0, opened: 1, closed: 1, reopened: 2 });
    },
    scaledTimeout(180000),
  );

  it(
    "ticks and armed reach the root",
    async () => {
      const set = await lookRoot({ ticks: { ticked: [] }, armed: ["tally"] });
      const unset = await lookRoot();
      const reply = (recording: typeof set) =>
        recording.commands.find(({ command }) => command === "read_scan_ticks")
          ?.reply as { ticked: string[] };
      const plan = (recording: typeof set) =>
        recording.commands.find(
          ({ command, args }) =>
            command === "core_call" && args.op === "scan.plan",
        )?.args as { args: { ticks: { armed: string[] } } };

      expect(reply(set).ticked).toEqual([]);
      expect(plan(set).args.ticks.armed).toEqual(["tally"]);
      expect(reply(unset).ticked).toEqual(["crap", "mutation"]);
      expect(plan(unset).args.ticks.armed).toEqual(["crap"]);
    },
    scaledTimeout(180000),
  );

  it(
    "a stopped run is recorded as stopped",
    async () => {
      const gate = new Gate();
      let killed = false;
      let began = false;

      gate.hold();

      const held = heldProgram(sensorProgram("tally"), gate);
      const recording = await lookRoot({
        config: TALLY_ONLY,
        ticks: { ticked: ["tally"] },
        armed: ["tally"],
        programs: {
          "recognizer-sense-tally": (call) => {
            if (call.args[0] !== "run") {
              return held(call);
            }

            began = true;

            return (async () => {
              const result = await held(call);

              killed = call.killed;

              return result;
            })();
          },
        },
        stages: [
          {
            name: "stopped",
            run: async (root) => {
              const host = await untilHolds(
                root.service,
                () => root.view.explorer()?.host,
              );

              const ran = host.run(null);

              await untilHolds(root.service, () => (began ? true : undefined));

              const stopped = host.stop();

              await settled(root, Promise.all([stopped, ran]));
            },
          },
        ],
      });
      const ended = endedTally(recording.events);

      gate.open();

      expect(ended.length).toBeGreaterThan(0);
      expect(ended[ended.length - 1]?.state).toBe("stopped");
      expect(killed).toBe(true);
    },
    scaledTimeout(180000),
  );

  describe.skipIf(webkit === undefined)("in the page", () => {
    let held = null as unknown as { before: number; after: number };
    let disposed = null as unknown as { requests: number; rows: number };
    let carried = null as unknown as { before: number; after: number };
    let facts = null as unknown as { refused: string; served: unknown };
    let gated = null as unknown as { before: number; after: number };
    let readBack = null as unknown as { commands: string[] };
    let delivered = null as unknown as { before: number; after: number };
    let planGaps = null as unknown as GapFacts;
    let startGaps = null as unknown as GapFacts;
    let noScanner = null as unknown as { sent: boolean; text: string };
    let report = null as unknown as {
      first: { served: number; next: string };
      last: { served: number; total: number; next: string };
    };
    let claim = null as unknown as {
      before: { served: number; claimed: string[] };
      after: { served: number; claimed: string[] };
      received: number;
    };
    let heldClaim = null as unknown as {
      during: { served: number; claimed: string[] };
      after: { served: number; claimed: string[] };
      received: number;
    };
    let deferral = null as unknown as {
      during: { served: number; settling: number; deferred: number };
      after: { served: number };
      received: number;
    };
    let heldNoDefer = null as unknown as {
      during: { served: number; settling: number; deferred: number };
    };
    let runList = null as unknown as { runEvents: string[]; starts: number };
    let twoEvents = null as unknown as { served: number; received: number };
    let counted = null as unknown as {
      plain: number;
      held: number;
      settled: number;
    };

    beforeAll(async () => {
      report = await collectFacts(
        replayHarness(
          REPLAY([{ n: 1 }]),
          `installRecording(recording);
  const internals = window.__TAURI_INTERNALS__;
  const handler = internals.transformCallback(() => {});
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  facts.first = dbg();
  await internals.invoke("core_call", { op: "other.op", args: {} });
  await until(() => dbg().served === dbg().total, "every event served");
  facts.last = dbg();`,
        ),
        "look-root-report",
      );
      claim = await collectFacts(
        replayHarness(
          REPLAY(
            [{ stream: "s1", n: 1 }],
            [
              {
                command: "core_call",
                args: { op: "scan.start", args: {} },
                reply: { ok: "s1" },
              },
            ],
          ),
          `installRecording(recording);
  const internals = window.__TAURI_INTERNALS__;
  let received = 0;
  const handler = internals.transformCallback(() => { received += 1; });
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  await internals.invoke("core_call", { op: "other.op", args: {} });
  facts.before = dbg();
  await internals.invoke("core_call", { op: "scan.start", args: {} });
  await until(() => dbg().served === 1, "the claimed event");
  facts.after = dbg();
  facts.received = received;`,
        ),
        "look-root-claim",
      );
      heldClaim = await collectFacts(
        replayHarness(
          REPLAY(
            [{ stream: "s1", n: 1 }],
            [
              {
                command: "core_call",
                args: { op: "scan.start", args: {} },
                reply: { ok: "s1" },
              },
            ],
          ),
          `let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  installRecording(recording, {
    hold: (command, args) => (command === "core_call" && args.op === "scan.start" ? gate : undefined),
  });
  const internals = window.__TAURI_INTERNALS__;
  let received = 0;
  const handler = internals.transformCallback(() => { received += 1; });
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  const reply = internals.invoke("core_call", { op: "scan.start", args: {} });
  await until(() => dbg().parked >= 1, "the held scan.start reaching the hold");
  facts.during = dbg();
  release();
  await reply;
  await until(() => dbg().served === 1, "the claimed event");
  facts.after = dbg();
  facts.received = received;`,
        ),
        "look-root-held-claim",
      );
      deferral = await collectFacts(
        replayHarness(
          REPLAY([{ n: 1 }]),
          `let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  installRecording(recording, {
    answer: (command, args) => (command === "core_call" && args.op === "other.op" ? gate : undefined),
  });
  const internals = window.__TAURI_INTERNALS__;
  let received = 0;
  const handler = internals.transformCallback(() => { received += 1; });
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  const reply = internals.invoke("core_call", { op: "other.op", args: {} });
  await until(() => dbg().deferred >= 1, "the event deferred");
  facts.during = dbg();
  release();
  await reply;
  await until(() => dbg().served === 1, "the deferred event");
  facts.after = dbg();
  facts.received = received;`,
        ),
        "look-root-deferred",
      );
      heldNoDefer = await collectFacts(
        replayHarness(
          REPLAY([{ n: 1 }]),
          `let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  installRecording(recording, {
    hold: (command, args) => (command === "core_call" && args.op === "other.op" ? gate : undefined),
  });
  const internals = window.__TAURI_INTERNALS__;
  const handler = internals.transformCallback(() => {});
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  const reply = internals.invoke("core_call", { op: "other.op", args: {} });
  await until(() => dbg().served === 1, "the event served while the reply is held");
  facts.during = dbg();
  release();
  await reply;`,
        ),
        "look-root-held-no-defer",
      );
      runList = await collectFacts(
        replayHarness(
          REPLAY(
            [{ n: 1 }, { n: 2, run: { phase: "finished" } }],
            [
              {
                command: "core_call",
                args: { op: "scan.start", args: {} },
                reply: { ok: "r1" },
              },
            ],
          ),
          `installRecording(recording);
  const internals = window.__TAURI_INTERNALS__;
  const handler = internals.transformCallback(() => {});
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  await internals.invoke("core_call", { op: "scan.start", args: {} });
  await until(() => dbg().served === 2, "both events served");
  facts.runEvents = dbg().runEvents;
  facts.starts = dbg().starts;`,
        ),
        "look-root-run-events",
      );
      twoEvents = await collectFacts(
        replayHarness(
          REPLAY([{ n: 1 }, { n: 2 }]),
          `installRecording(recording);
  const internals = window.__TAURI_INTERNALS__;
  let received = 0;
  const handler = internals.transformCallback(() => { received += 1; });
  await internals.invoke("plugin:event|listen", { event: "core-event", handler });
  await internals.invoke("core_call", { op: "other.op", args: {} });
  await until(() => dbg().served === 2, "both events served");
  facts.served = dbg().served;
  facts.received = received;`,
        ),
        "look-root-two-events",
      );
      counted = await collectFacts(
        replayHarness(
          REPLAY([]),
          `let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  const served = installRecording(recording, {
    hold: (command, args) => (command === "core_call" && args.op === "other.op" ? gate : undefined),
  });
  await window.__TAURI_INTERNALS__.invoke("plugin:event|listen", { event: "x", handler: 0 });
  facts.plain = served.pending();
  const reply = window.__TAURI_INTERNALS__.invoke("core_call", { op: "other.op", args: {} });
  facts.held = served.pending();
  release();
  await reply;
  facts.settled = served.pending();`,
        ),
        "look-root-pending",
      );
      const { produced: _held, ...marked } = await lookRoot(unregisteredAfter);
      disposed = await collectFacts(
        pageHarness(
          marked,
          `const drawn = await drawRecording(host, recording, { until: "first" });
  click(host.querySelector(".rail-scan"));
  await tick();
  drawn.dispose();
  const target = window.__TAURI_INTERNALS__;
  const original = target.invoke;
  facts.requests = 0;
  target.invoke = (...given) => { if (!String(given[0]).startsWith("plugin:event|")) facts.requests += 1; return original(...given); };
  drawn.release("second");
  await tick();
  await tick();
  await tick();
  facts.rows = unregistered();`,
        ),
        "look-root-dispose",
      );
      const { produced: _carried, ...plain } = await lookRoot();

      held = await collectFacts(
        pageHarness(
          marked,
          `const drawn = await drawRecording(host, recording, { until: "first" });
  click(host.querySelector(".rail-scan"));
  await tick();
  facts.before = unregistered();
  drawn.release("second");
  await tick();
  await tick();
  await tick();
  facts.after = unregistered();`,
        ),
        "look-root-mark",
      );
      carried = await collectFacts(
        pageHarness(
          plain,
          `let drawn = await drawRecording(host, recording);
  click(host.querySelector(".rail-scan"));
  await tick();
  facts.before = host.querySelectorAll(".scan-row").length;
  const carry = drawn.explorer().carry();
  drawn.dispose();
  host.replaceChildren();
  drawn = await drawRecording(host, recording, { carried: carry });
  await tick();
  facts.after = host.querySelectorAll(".scan-row").length;`,
        ),
        "look-root-carry",
      );
      const { produced: _gated, ...gatedRecording } = await lookRoot();

      gated = await collectFacts(
        pageHarness(
          gatedRecording,
          `let release = () => {};
  const gate = new Promise((resolve) => { release = resolve; });
  const pending = drawRecording(host, recording, {
    hold: (command, args) => (command === "core_call" && args.op === "scan.start" ? gate : undefined),
  });
  try {
    for (let turn = 0; turn < 100; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
    facts.before = host.querySelectorAll(".rail-scan").length;
  } finally {
    release();
  }
  const drawn = await pending;
  facts.after = host.querySelectorAll(".rail-scan").length;
  drawn.dispose();`,
        ),
        "look-root-held",
      );
      const { produced: _read, ...readRecording } = await lookRoot();

      readBack = await collectFacts(
        pageHarness(
          readRecording,
          `const drawn = await drawRecording(host, recording);
  click(host.querySelector(".rail-scan"));
  await tick();
  facts.commands = drawn.sent().map((one) => one.command === "core_call" ? "core_call:" + one.args.op : one.command);
  drawn.dispose();`,
        ),
        "look-root-sent",
      );
      const { produced: _later, ...laterRecording } = await lookRoot({
        stages: [
          { name: "before", run: async () => {} },
          editedAfterScan("edited", {
            "api/src/a.ts": "export const a = 2;\n",
          }),
        ],
      });

      delivered = await collectFacts(
        pageHarness(
          laterRecording,
          `const drawn = await drawRecording(host, recording, { until: "before" });
  click(host.querySelector(".rail-scan"));
  await tick();
  let mutations = 0;
  const watcher = new MutationObserver((records) => { mutations += records.length; });
  watcher.observe(host, { childList: true, subtree: true, characterData: true, attributes: true });
  await tick();
  facts.before = mutations;
  drawn.release("edited");
  await tick();
  await tick();
  facts.after = mutations;
  watcher.disconnect();
  drawn.dispose();`,
        ),
        "look-root-later",
      );
      const { produced: _planGaps, ...planGapsRecording } = await lookRoot();

      planGaps = await collectFacts(
        pageHarness(planGapsRecording, gapsDraw("scan.plan")),
        "look-root-plan-gaps",
      );

      const { produced: _startGaps, ...startGapsRecording } = await lookRoot();

      startGaps = await collectFacts(
        pageHarness(startGapsRecording, gapsDraw("scan.start")),
        "look-root-start-gaps",
      );

      const { produced: _noScanner, ...noScannerRecording } = await lookRoot({
        ticks: { ticked: [] },
        stages: [
          {
            name: "refused",
            run: async (root) => {
              const clear = (folder: string): void => {
                for (const entry of root.io.files.readDir(folder)) {
                  const path = `${folder}/${entry.name}`;

                  if (entry.kind === "directory") {
                    if (entry.name !== ".git") {
                      clear(path);
                    }
                  } else if (entry.name.endsWith(".ts")) {
                    root.io.files.remove(path);
                  }
                }
              };

              clear(root.repository);

              const host = await untilHolds(
                root.service,
                () => root.view.explorer()?.host,
              );

              await settled(root, host.run(null));

              await untilHolds(root.service, () =>
                root.service.started.length > 0 ? true : undefined,
              );
            },
          },
        ],
      });

      noScanner = await collectFacts(
        pageHarness(
          noScannerRecording,
          `const refusedStart = recording.commands.filter((one) => one.command === "core_call" && one.args.op === "scan.start").at(-1).reply;
  const drawn = await drawRecording(host, recording, {
    claimed: recording.events.map((e) => e.stream).filter(Boolean),
    answer: (command, args) => command === "core_call" && args.op === "scan.start" ? refusedStart : undefined,
  });
  click(host.querySelector(".rail-scan"));
  for (let i = 0; i < 40; i += 1) await tick();
  facts.sent = drawn.sent().some((one) => one.command === "core_call" && one.args.op === "scan.start");
  facts.text = document.querySelector(".window").textContent;
  drawn.dispose();`,
        ),
        "look-root-no-scanner",
      );

      const { produced: _produced, ...recording } = await lookRoot({
        answers: { "nonesuch.op": { ok: 7 } },
      });

      facts = await collectFacts(harness(recording), "look-root");
    }, scaledTimeout(540000));

    it("the debug report names no next event once every event is served", () => {
      expect(report.first.served).toBe(0);
      expect(report.first.next).not.toBe("null");
      expect(report.last.served).toBe(report.last.total);
      expect(report.last.next).toBe("null");
    });

    it("an event of an unclaimed stream is served only after its start reply claims it", () => {
      expect(claim.before.served).toBe(0);
      expect(claim.before.claimed).toEqual([]);
      expect(claim.after.served).toBe(1);
      expect(claim.after.claimed).toEqual(["s1"]);
      expect(claim.received).toBe(1);
    });

    it("a held start reply claims its stream only when it is released", () => {
      expect(heldClaim.during.served).toBe(0);
      expect(heldClaim.during.claimed).toEqual([]);
      expect(heldClaim.after.served).toBe(1);
      expect(heldClaim.after.claimed).toEqual(["s1"]);
      expect(heldClaim.received).toBe(1);
    });

    it("an event is deferred while a request is in flight and served after it replies", () => {
      expect(deferral.during.served).toBe(0);
      expect(deferral.during.settling).toBe(1);
      expect(deferral.after.served).toBe(1);
      expect(deferral.received).toBe(1);
    });

    it("a held reply does not defer events", () => {
      expect(heldNoDefer.during.served).toBe(1);
      expect(heldNoDefer.during.settling).toBe(0);
      expect(heldNoDefer.during.deferred).toBe(0);
    });

    it("two recorded events are both served and received", () => {
      expect(twoEvents.served).toBe(2);
      expect(twoEvents.received).toBe(2);
    });

    it("lists each served run event and counts the starts (non-gating)", () => {
      expect(runList.runEvents.length).toBeGreaterThan(0);
      expect(runList.runEvents).toEqual(["1:finished"]);
      expect(runList.starts).toBe(1);
    });

    it("pending counts a held reply until it is released", () => {
      expect(counted.plain).toBe(0);
      expect(counted.held).toBe(1);
      expect(counted.settled).toBe(0);
    });

    it("a draw released only up to a mark serves no later event", () => {
      expect(held.before).toBe(0);
      expect(held.after).toBeGreaterThan(0);
    });

    it("a disposed draw makes no further requests", () => {
      expect(disposed.requests).toBe(0);
      expect(disposed.rows).toBe(0);
    });

    it("a drawn explorer's carry is handed to the next draw", () => {
      expect(carried.before).toBeGreaterThan(0);
      expect(carried.after).toBeGreaterThan(0);
    });

    it("a held reply is served only when released", () => {
      expect(gated.before).toBe(0);
      expect(gated.after).toBeGreaterThan(0);
    });

    it("the page's own commands are read back", () => {
      expect(readBack.commands.length).toBeGreaterThan(0);
      expect(readBack.commands).toContain("core_call:scan.plan");
    });

    it("host events delivered on demand reach the page after the first read", () => {
      expect(delivered.after).toBeGreaterThan(delivered.before);
    });

    it("a command with no recorded answer fails naming the command", () => {
      expect(facts.refused).toContain("nonesuch");
      expect(facts.refused).toContain('{"a":1}');
    });

    it("a gaps reply to the plan call shows the gap line and no JSON", () => {
      expect(planGaps.reached).toBe(true);
      expect(planGaps.text).toContain("crap needs coverage");
      expect(planGaps.text).not.toContain('{"kind"');
      expect(planGaps.text).not.toContain('"gaps":');
    });

    it("a gaps reply to the start call shows the gap line and no JSON", () => {
      expect(startGaps.reached).toBe(true);
      expect(startGaps.text).toContain("crap needs coverage");
      expect(startGaps.text).not.toContain('{"kind"');
      expect(startGaps.text).not.toContain('"gaps":');
    });

    it("a scan no installed scanner can read shows a refusal and never Scan complete", () => {
      expect(noScanner.sent).toBe(true);
      expect(noScanner.text).toContain("Scan refused");
      expect(noScanner.text).toContain(
        "no installed scanner reads this repository's files",
      );
      expect(noScanner.text).not.toContain("Scan complete");
    });

    it("a declared answer is served after the first draw", () => {
      expect(facts.served).toEqual({ ok: 7 });
    });
  });
});
