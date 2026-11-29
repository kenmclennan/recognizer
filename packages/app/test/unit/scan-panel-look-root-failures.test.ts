import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import {
  eachGroup,
  type Facts,
  GROUPS_FAILURES,
  scanPanelFacts,
} from "../scan-panel-look-root-support";

type Posted = { text: string; actions: string[] }[];

const failures = (posted: Posted, text: string) =>
  posted.filter((one) => one.text.includes(text));

describe.skipIf((await import("../../src/look-page")).webkit === undefined)(
  "the Scan panel on a failed scan",
  () => {
    let f = null as unknown as Facts;

    beforeAll(async () => {
      f = (await scanPanelFacts([...eachGroup(GROUPS_FAILURES)])).facts;
    }, scaledTimeout(900000));

    it("posts one Scan failed message for a scan command that is missing", () => {
      const posted = f.commandMissing as Posted;

      expect(posted.length).toBeGreaterThan(0);
      expect(failures(posted, "is not installed")).toEqual([
        expect.objectContaining({
          text: expect.stringMatching(/^Scan failed/),
        }),
      ]);
      expect(posted.some((one) => one.text.includes("exited non-zero"))).toBe(
        false,
      );
    });

    it("posts one Scan failed message for a scan command that exits non-zero", () => {
      const posted = f.commandExited as Posted;

      expect(posted.length).toBeGreaterThan(0);
      expect(failures(posted, "scanner broke")).toEqual([
        expect.objectContaining({
          text: expect.stringMatching(/^Scan failed/),
        }),
      ]);
      expect(posted.some((one) => one.text.includes("exited non-zero"))).toBe(
        false,
      );
    });

    it("posts one Scan failed message with Open log for a scanner that fails", () => {
      const posted = f.scannerFailure as Posted;

      expect(posted.length).toBeGreaterThan(0);

      const mine = failures(posted, "scanner broke");

      expect(mine).toHaveLength(1);
      expect(mine[0]?.text).toMatch(/^Scan failed - scan/);
      expect(mine[0]?.actions).toContain("Open log");
      expect(posted.some((one) => one.text.includes("typescript failed"))).toBe(
        false,
      );
    });
  },
);
