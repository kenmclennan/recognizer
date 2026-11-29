import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { collectFacts, FAKE_WORKER, webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import { type Snap, trailHarness, trailScenario } from "./trail-harness";

const STEPS = `
(async () => {
  await mount(1800, { tree: 280, inspector: 340 });
  const input = inspector();
  facts.keys = {};
  keyOn(input, "ArrowDown"); await tick();
  facts.keys.down1 = snap().kbd;
  keyOn(input, "ArrowDown"); await tick();
  facts.keys.down2 = snap().kbd;
  keyOn(input, "ArrowDown"); await tick();
  facts.keys.downEnd = snap().kbd;
  keyOn(input, "ArrowUp"); await tick();
  facts.keys.up = snap().kbd;
  keyOn(input, "ArrowUp"); await tick();
  keyOn(input, "ArrowUp"); await tick();
  facts.keys.upEnd = snap().kbd;
  keyOn(input, "ArrowRight"); await tick();
  facts.keys.right = snap();
  keyOn(input, "ArrowLeft"); await tick();
  facts.keys.left = snap();
  facts.keys.leftOnFirst = { before: snap().active, handled: keyOn(input, "ArrowLeft").defaultPrevented };
  facts.keys.spaceBefore = checked(0, "lib/a.py", "uses");
  keyOn(input, "ArrowDown"); await tick();
  keyOn(input, "ArrowUp"); await tick();
  keyOn(input, " "); await tick();
  facts.keys.spaceOn = checked(0, "lib/a.py", "uses");
  keyOn(input, " "); await tick();
  facts.keys.spaceOff = checked(0, "lib/a.py", "uses");
  facts.keys.routeBeforeP = snap().route;
  keyOn(input, "p"); await tick();
  facts.keys.afterP = { onCanvas: snap().onCanvas, route: snap().route };
  seenAtDocument.length = 0;
  keyOn(input, "Escape"); await tick();
  facts.keys.escapeTwo = { shown: snap().shown, seenAtDocument: [...seenAtDocument] };
  seenAtDocument.length = 0;
  const lone = keyOn(input, "Escape"); await tick();
  facts.keys.escapeOne = { shown: snap().shown, prevented: lone.defaultPrevented, seenAtDocument: [...seenAtDocument] };

  document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify(facts))));
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

type Facts = {
  keys: {
    down1: string[][];
    down2: string[][];
    downEnd: string[][];
    up: string[][];
    upEnd: string[][];
    right: Snap;
    left: Snap;
    leftOnFirst: { before: boolean[]; handled: boolean };
    spaceBefore: string;
    spaceOn: string;
    spaceOff: string;
    routeBeforeP: boolean;
    afterP: { onCanvas: string[]; route: boolean };
    escapeTwo: { shown: number; seenAtDocument: string[] };
    escapeOne: { shown: number; prevented: boolean; seenAtDocument: string[] };
  };
};

describe.skipIf(webkit === undefined)("the trail with the keyboard", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    const { produced: _produced, ...recording } = await lookRoot(
      trailScenario(),
    );

    f = await collectFacts<Facts>(
      trailHarness(recording, STEPS, FAKE_WORKER),
      "trail-keys",
    );
  }, scaledTimeout(120000));

  it("moves a highlighted row with Up and Down and stops at both ends", () => {
    expect(f.keys.down1).toEqual([["lib/a.py:uses"]]);
    expect(f.keys.down2).toEqual([["lib/b.py:uses"]]);
    expect(f.keys.downEnd).toEqual([["lib/b.py:uses"]]);
    expect(f.keys.up).toEqual([["lib/a.py:uses"]]);
    expect(f.keys.upEnd).toEqual([["lib/a.py:uses"]]);
  });
  it("follows the highlighted row with Right and goes back one panel with Left", () => {
    expect(f.keys.right.heads).toEqual(["hub.py", "a.py"]);
    expect(f.keys.right.active).toEqual([false, true]);
    expect(f.keys.left.active).toEqual([true, false]);
    expect(f.keys.left.kbd[0]).toEqual(["lib/a.py:uses"]);
    expect(f.keys.left.heads).toEqual(["hub.py", "a.py"]);
    expect(f.keys.leftOnFirst).toEqual({
      before: [true, false],
      handled: false,
    });
  });
  it("ticks the highlighted row on and off the canvas with Space", () => {
    expect(f.keys.spaceBefore).toBe("false");
    expect(f.keys.spaceOn).toBe("true");
    expect(f.keys.spaceOff).toBe("false");
  });
  it("puts the trail on the canvas with P", () => {
    expect(f.keys.routeBeforeP).toBe(false);
    expect(f.keys.afterP.onCanvas).toEqual(["app/hub.py", "lib/a.py"]);
    expect(f.keys.afterP.route).toBe(true);
  });
  it("closes the last panel with Escape and lets Escape through when only one is left", () => {
    expect(f.keys.escapeTwo.shown).toBe(1);
    expect(f.keys.escapeTwo.seenAtDocument).toEqual([]);
    expect(f.keys.escapeOne.prevented).toBe(true);
    expect(f.keys.escapeOne.seenAtDocument).toEqual(["Escape"]);
  });
});
