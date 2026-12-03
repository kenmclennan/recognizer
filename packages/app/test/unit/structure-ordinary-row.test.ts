import { type ScanPlanView, TickSelection } from "@recognizer/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, here, webkit } from "../../src/look-page";
import { rowSensors, type ScanTicks } from "../../src/scan-panel-model";
import { coreReply } from "../../src/scan-source";
import type { InstalledSensors } from "../../src/sensor-run";
import { disposeRoots } from "../app-harness";
import { configOf, plainSensor } from "../fixtures";
import type { inProcessAppRoot } from "../in-process-root";
import { lookRoot } from "../look-root";
import { sampleFiles, sensorsOf } from "../rescan-support";

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

const LIST: InstalledSensors = {
  status: "ok",
  sensors: [
    plainSensor("structure", { display: "Structure checks" }),
    plainSensor("crap", { display: "C.R.A.P." }),
  ],
};

const rows = () => rowSensors(configOf(null), LIST, ["crap", "structure"]);

type Sent = { op: string; args: Record<string, unknown> };

type TickFacts = {
  before: boolean;
  unticked: { checked: boolean; sent: Sent[] };
  ticked: { checked: boolean; sent: Sent[] };
};

const HARNESS = (recording: unknown) => `
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording, settle } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
${FAKE_WORKER}

const recording = ${JSON.stringify(recording)};
const click = (node) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const box = () => document.querySelector('.scan-row[data-sensor="structure"] .scan-tick');

(async () => {
const drawn = await drawRecording(document.getElementById("content"), recording, { answer: pageAnswers(recording) });
await settle(drawn);
click(document.querySelector(".rail-scan"));
await settle(drawn);

const calls = (from) => drawn.sent().slice(from).filter((one) => one.command === "core_call").map((one) => ({ op: one.args.op, args: one.args.args }));
const setTick = async (checked) => {
  const from = drawn.sent().length;
  box().checked = checked;
  box().dispatchEvent(new Event("change", { bubbles: true }));
  await settle(drawn);
  return { checked: box().checked, sent: calls(from) };
};

const before = box().checked;
const unticked = await setTick(false);
const ticked = await setTick(true);

document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify({ before, unticked, ticked }))));
})().catch((e) => { document.getElementById("out").textContent = btoa(unescape(encodeURIComponent("ERR " + e.message + " " + e.stack))); });
`;

describe("the structure sensor as an ordinary row", () => {
  it("the structure sensor row is built from the installed list like any other", () => {
    const built = rows();

    expect(built.map(({ name }) => name)).toEqual(["structure", "crap"]);
    expect(built.find(({ name }) => name === "structure")).toMatchObject({
      runsTests: false,
    });
  });

  it("the structure row takes its name from the manifest", () => {
    expect(rows().find(({ name }) => name === "structure")?.display).toBe(
      "Structure checks",
    );
  });

  const ticksNaming = (ticked: string[]): ScanTicks => ({
    describe: false,
    ticked,
    armed: [],
    onlyView: false,
    suites: {},
    folds: [],
  });

  it("a ticked list names each sensor on its own", () => {
    expect(
      TickSelection.of(ticksNaming(["structure"])).phases(rows()).sense,
    ).toEqual(["structure"]);
    expect(
      TickSelection.of(ticksNaming(["crap"])).phases(rows()).sense,
    ).toEqual(["crap"]);
    expect(
      TickSelection.of(ticksNaming(["structure", "crap"])).phases(rows()).sense,
    ).toEqual(["structure", "crap"]);
    expect(TickSelection.of(ticksNaming([])).phases(rows()).sense).toEqual([]);
  });
});

describe.skipIf(webkit === undefined)(
  "the structure sensor as an ordinary row",
  () => {
    let facts = null as unknown as TickFacts;
    let root = null as unknown as Root;

    beforeAll(async () => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const { produced: _produced, ...recording } = await lookRoot({
        config: `${config}  structure: {}\n`,
        programs,
        files: sampleFiles(),
        ticks: {
          describe: false,
          sensors: false,
          ticked: ["structure", "alpha"],
          remembered: true,
        },
        warm: async (warmed) => {
          root = warmed;
        },
      });

      facts = await collectFacts<TickFacts>(
        HARNESS(recording),
        "structure-ordinary-row",
      );
    }, scaledTimeout(180_000));

    afterAll(disposeRoots);

    const tickChanges = (sent: Sent[]) =>
      sent
        .filter(({ op }) => op === "scan.ticks")
        .flatMap(({ args }) => args.changes as Record<string, unknown>[]);

    const senseAfter = async (sent: Sent[]) => {
      const asked = sent.filter(({ op }) => op === "scan.plan").at(-1);

      expect(asked).toBeDefined();

      const plan = coreReply<ScanPlanView>(
        await root.service.call("scan.plan", {
          ...asked?.args,
          repository: root.repository,
        }),
      );

      return plan.intent.sense;
    };

    it("ticking the structure row sends a plain tick change", async () => {
      expect(facts.before).toBe(true);
      expect(facts.unticked.checked).toBe(false);
      expect(facts.ticked.checked).toBe(true);

      const changes = [
        ...tickChanges(facts.unticked.sent),
        ...tickChanges(facts.ticked.sent),
      ];

      expect(changes).toEqual([
        expect.objectContaining({
          kind: "plain",
          sensor: "structure",
          ticked: false,
        }),
        expect.objectContaining({
          kind: "plain",
          sensor: "structure",
          ticked: true,
        }),
      ]);
      expect(changes.map(({ kind }) => kind)).not.toContain("analysis");

      expect(await senseAfter(facts.unticked.sent)).not.toContain("structure");
      expect(await senseAfter(facts.ticked.sent)).toContain("structure");
    });
  },
);
