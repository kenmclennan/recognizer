import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { webkit } from "../../src/look-page";
import { lookRoot } from "../look-root";
import {
  ACCENT,
  eachGroup,
  type Facts,
  GREEN,
  GROUPS3A,
  SCENARIOS,
  scanPanelFacts,
} from "../scan-panel-look-root-support";

describe.skipIf(webkit === undefined)("the Scan panel", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    f = (await scanPanelFacts([...eachGroup(GROUPS3A)])).facts;
  }, scaledTimeout(900000));

  it("advances the Scan panel header and a finished row's age on the minute tick and sends nothing", () => {
    expect(f.run.aged.ticks).toBe(1);
    expect(f.run.aged.before).toEqual({ header: "Ran just now", crap: "now" });
    expect(f.run.aged.after).toEqual({
      header: "Ran 3 minutes ago",
      crap: "3m",
    });
    expect(f.run.aged.sentAfter).toBe(f.run.aged.sentBefore);
    expect(f.run.aged.startsAfter).toBe(f.run.aged.startsBefore);
  });

  it("keeps keyboard focus on the same Scan panel checkbox across the minute tick", () => {
    expect(f.run.focus.before.focused).toBe(true);
    expect(f.run.focus.after.replaced).toBe(true);
    expect(f.run.focus.after.key).toBe(f.run.focus.before.key);
    expect(f.run.focus.after.isCheckbox).toBe(true);
    expect(f.run.focus.after.connected).toBe(true);
  });

  it("advances an open tray's message ages on the minute tick without dropping focus", () => {
    expect(f.run.tray.before.whens.length).toBeGreaterThanOrEqual(1);
    expect(f.run.tray.before.whens.every((w: string) => w === "just now")).toBe(
      true,
    );
    expect(f.run.tray.after.whens.every((w: string) => w === "3 min ago")).toBe(
      true,
    );
    expect(f.run.tray.after.sameCards).toBe(true);
    expect(f.run.tray.after.freshWhens).toBe(true);
    expect(f.run.tray.focusKept).toBe(true);
    expect(f.run.tray.afterFocus.every((w: string) => w === "4 min ago")).toBe(
      true,
    );
  });

  it("renders an updated tray age exactly like a fresh one", () => {
    const { updatedMarkup, freshMarkup, updatedChildren, styleMatch } =
      f.run.tray.compare;

    expect(updatedMarkup.length).toBeGreaterThanOrEqual(1);
    expect(updatedMarkup.every((m: string) => m.includes("3 min ago"))).toBe(
      true,
    );
    expect(updatedMarkup).toEqual(freshMarkup);
    expect(updatedChildren.every((n: number) => n === 1)).toBe(true);
    expect(styleMatch).toBe(true);
  });

  it("matches the run card while running: A scan is running., every planned row running, the Scanning card with a row bar and a single Stop", () => {
    expect(f.run.first).not.toBeNull();
    expect(f.run.heldSamples).toBe(0);
    expect(f.run.heldPlans).toBe(1);
    expect(f.run.plans).toEqual([
      {
        describe: "stale",
        sense: ["structure", "tally", "crap"],
        modules: ["app/a.py", "app/b.py"],
        plannedMs: {},
      },
    ]);
    expect(f.run.first.header).toBe("A scan is running.");
    expect(
      f.run.first.rows
        .filter((r: Facts) => r.spinner > 0)
        .map((r: Facts) => r.key),
    ).toEqual(["describe", "crap", "structure", "tally"]);
    expect([0, 3, 5].map((i) => f.run.first.rows[i].state)).toEqual([
      "0 of 2",
      "running",
      "running",
    ]);
    expect(f.run.first.rows[0].color).toBe(ACCENT);
    expect(f.run.first.summary).toMatchObject({
      shape: "run-card",
      tone: "run",
      head: "ScanningNo estimate yet",
      bar: 0,
      spinning: true,
    });
    expect(f.run.first.rowBars).toBe(1);
    expect(f.run.first.buttons).toEqual([
      { text: "Stop", disabled: false, spinner: 0 },
    ]);
    expect(f.run.footer.text).toBe(
      "Updating 2 files\u2026 Describing\u2026 0 of 2 files",
    );
    expect(f.run.footer.buttons).toEqual(["bell"]);
    expect(f.run.footerAfter.text).toBe("");
    expect(f.run.footerAfter.buttons).toEqual(["bell"]);
    expect(f.run.first.rows.every((r: Facts) => r.disabled)).toBe(true);
  });

  it("moves each row on as it finishes and draws no bar once the run is over", () => {
    const row = (panel: Facts, key: string) =>
      panel.rows.find((r: Facts) => r.key === key);

    expect(row(f.run.afterDescribe, "tally").state).toBe("running");
    expect(row(f.run.afterDescribe, "crap").state).toBe("running");
    expect(row(f.run.afterDuplication, "crap").state).toBe("now");
    expect(row(f.run.afterDuplication, "crap").color).toBe(GREEN);
    expect(row(f.run.afterDuplication, "tally").state).toBe("running");
    expect(row(f.run.after, "tally").state).toBe("now");
    expect(row(f.run.after, "crap").state).toBe("now");
    expect(f.run.after.header).toBe("Ran just now");
    expect(f.run.after.rowBars).toBe(0);
    expect(f.run.after.summary.bar).toBe(0);
    expect(f.run.after.summary.shape).not.toBe("running");
  });

  it("posts the describe result, the completion and the start to the tray in order for a finished run", () => {
    expect(f.run.messages.map((m: Facts) => m.text)).toEqual([
      "Describe wrote 2 lines, 0 files failed.",
      expect.stringMatching(/^Scan complete - \d+s$/),
      "Scan started - C.R.A.P., Structural analysis, tally, describe",
    ]);
  });

  it("posts only the start to the tray for a stopped run", () => {
    expect(f.stopMessages.map((m: Facts) => m.text)).toEqual([
      "Scan started - Structural analysis, describe",
    ]);
  });

  it("keeps a tests-running tick after the scan it ran in and writes it", () => {
    expect(f.run.crapTickAfter).toBe(true);
    expect(f.run.written.at(-1)).toContain("crap");
  });

  it("stops a running scan from the Scan panel with a single Stop button, sends scan.stop once and leaves the footer empty", () => {
    expect(f.stopWhileRunning.order).toEqual(["scan-stop"]);
    expect(f.stopWhileRunning.count).toBe(1);
    expect(f.stop.stops).toBe(1);
    expect(f.stop.footer).toBe("");
    expect(f.stop.footerButtons).toEqual(["bell"]);
    expect(f.stop.stopAfter).toBe(0);
    expect(f.stop.button).toBe("Update 2 files");
    expect(f.stop.disabled).toBe(false);
  });

  it("(non-gating) disables the mode toggle while a scan runs and keeps Stop enabled", () => {
    expect(f.modeWhileRunning.disabled).toEqual([true, true]);
    expect(f.modeWhileRunning.stopEnabled).toBe(true);
  });

  it("disables every row's checkbox while a run is in progress, ignores a label click, and re-enables them on Stop", () => {
    expect(f.ticksWhileRunning.disabled.length).toBeGreaterThan(0);
    expect(f.ticksWhileRunning.disabled.every(Boolean)).toBe(true);
    expect(f.ticksWhileRunning.unchanged).toBe(true);
    expect(f.ticksWhileRunning.stopEnabled).toBe(true);
    expect(f.ticksAfterStop.length).toBeGreaterThan(0);
    expect(f.ticksAfterStop.filter(Boolean)).toHaveLength(0);
  });

  it(
    "refuses a second scan while one runs",
    async () => {
      const recording = await lookRoot(SCENARIOS().running);

      expect(recording.answers["scan.second"]).toEqual({
        outcome: { status: "refused", reason: "lock" },
        otherLines: 0,
      });
      expect(f.run.plans).toHaveLength(1);
    },
    scaledTimeout(300000),
  );
});
