import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { type Snap, trailHarness, trailScenario } from "./trail-harness";

const STEPS = `
(async () => {
  await mount(1280, { tree: 280, inspector: 340 });
  await follow(0, "lib/a.py");
  await followActive("lib/c.py");
  await followActive("lib/d.py");
  facts.narrow = snap();
  click(qa(".inspector-strip")[0]);
  await tick();
  facts.narrowBack = snap();
  current.wrap.style.width = "1800px";
  click(qa(".inspector-strip")[0]);
  await tick();
  facts.widened = snap();

  await mount(1280, { tree: 280, inspector: 480 });
  await follow(0, "lib/a.py");
  facts.dragged480 = snap();

  await mount(1280, { tree: 280, inspector: 640 });
  await follow(0, "lib/a.py");
  facts.wide640 = snap();

  await mount(1400, { tree: 280, inspector: 640 });
  await follow(0, "lib/a.py");
  facts.roomy640 = snap();

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  narrow: Snap;
  narrowBack: Snap;
  widened: Snap;
  dragged480: Snap;
  wide640: Snap;
  roomy640: Snap;
};

describe.skipIf(webkit === undefined)(
  "the trail across inspector widths",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      const { produced: _produced, ...recording } = await lookRoot(
        trailScenario(),
      );

      f = await collectFacts<Facts>(
        trailHarness(recording, STEPS, FAKE_WORKER),
        "trail-width",
      );
    }, scaledTimeout(120000));

    it("keeps the canvas at 400px by folding panels in a narrow explorer", () => {
      expect(f.narrow.shown).toBe(1);
      expect(f.narrow.strips).toEqual(["hub.py", "a.py", "c.py"]);
      expect(f.narrow.canvas).toBeGreaterThanOrEqual(400);
      expect(f.narrowBack.shown).toBe(1);
      expect(f.narrowBack.canvas).toBeGreaterThanOrEqual(400);
    });
    it("restores three panels with the canvas still at 400px when the explorer widens", () => {
      expect(f.widened.shown).toBe(3);
      expect(f.widened.strips).toEqual(["hub.py"]);
      expect(f.widened.canvas).toBeGreaterThanOrEqual(400);
    });
    it("narrows two panels to the inspector minimum beside a 480px inspector instead of folding one", () => {
      expect(f.dragged480.shown).toBe(2);
      expect(f.dragged480.strips).toEqual([]);
      expect(f.dragged480.widths).toEqual([280, 280]);
      expect(f.dragged480.canvas).toBeGreaterThanOrEqual(400);
    });
    it("shows both panels with no strip at a 640px inspector with two panels on the trail", () => {
      expect(f.wide640.shown).toBe(2);
      expect(f.wide640.strips).toEqual([]);
      expect(f.wide640.widths).toEqual([280, 280]);
      expect(f.wide640.canvas).toBeGreaterThanOrEqual(400);
    });
    it("narrows to the largest width that fits, not to the minimum, when there is room", () => {
      expect(f.roomy640.shown).toBe(2);
      expect(f.roomy640.strips).toEqual([]);
      expect(f.roomy640.widths).toEqual([340, 340]);
      expect(f.roomy640.canvas).toBeGreaterThanOrEqual(400);
    });
  },
);
