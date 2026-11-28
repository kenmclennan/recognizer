import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeEndToEnd, untilHolds } from "../roots";
import { repositoryFiles } from "./real-repositories";
import {
  endMessages,
  manifestOf,
  openedHost,
  REAL_TEST_TIMEOUT,
  realRoot,
  SCAN_CEILING_MS,
  SCANNERS,
  scanToEnd,
  trayTexts,
} from "./real-support";

const STALE_LIMIT_MS = 10_000;

describe("the scan lifecycle with real plugins", () => {
  for (const { command, language } of SCANNERS) {
    it(
      `a ${language} scan finishes and names its scanner in the run`,
      async () => {
        const root = await realRoot(language);
        const manifest = manifestOf(command);

        expect(await scanToEnd(root)).toBe("finished");

        const ends = endMessages(root.view);

        expect(
          ends.some((text) => /^Scan complete - \d+[hms]/.test(text)),
          `${language} tray: ${JSON.stringify(trayTexts(root.view))}`,
        ).toBe(true);
        expect(ends.some((text) => /^Scan failed/.test(text))).toBe(false);

        const files = (root.view.loaded()?.scans ?? []).map(({ file }) => file);

        expect(
          files.some((file) => file.includes(manifest.name)),
          JSON.stringify(files),
        ).toBe(true);
      },
      REAL_TEST_TIMEOUT,
    );
  }

  it(
    "a sensor with no installed program refuses the scan naming that sensor",
    async () => {
      const root = await realRoot("python", {
        files: {
          ".recognizer/config.yaml":
            "sensors:\n  nosuch:\n    manifest: [recognizer-sense-nosuch, manifest]\n",
        },
        ticked: ["nosuch"],
      });

      expect(await scanToEnd(root, ["nosuch"])).toBe("refused");

      const host = await openedHost(root);
      const run = host.runView?.()?.run;

      expect(JSON.stringify(run?.gaps)).toContain("recognizer-sense-nosuch");
    },
    REAL_TEST_TIMEOUT,
  );

  it(
    "a registered sensor whose command exits non-zero reports Scan failed naming it and never Scan complete",
    async () => {
      const root = await realRoot("typescript", {
        files: {
          ".recognizer/config.yaml": `${repositoryFiles("typescript")[".recognizer/config.yaml"]}  broken:\n    manifest: [recognizer-sense-crap, manifest]\n    command: [sh, -c, "echo boom >&2; exit 3", x, "{repository}", "{commit}", "{output}"]\n`,
        },
        ticked: ["broken"],
      });

      const state = await scanToEnd(root, ["broken"]);
      const ends = endMessages(root.view);

      expect(state, JSON.stringify(trayTexts(root.view))).toBe("failed");
      expect(ends).toHaveLength(1);
      expect(ends[0]).toMatch(/^Scan failed - [^:]+: .+/);
      expect(ends.some((text) => /^Scan complete/.test(text))).toBe(false);
    },
    REAL_TEST_TIMEOUT,
  );

  it(
    "C.R.A.P. reads current after its run and stale after an uncommitted test edit",
    async () => {
      const root = await realRoot("typescript", { ticked: ["crap"] });

      expect(await scanToEnd(root, ["crap"])).toBe("finished");

      await untilHolds(
        root.service,
        () => (root.view.freshnessOf("crap") === "current" ? true : undefined),
        SCAN_CEILING_MS,
      );

      const { elapsedMs, limitMs } = await timeEndToEnd(root.service, {
        limitMs: STALE_LIMIT_MS,
        action: () =>
          appendFileSync(
            `${root.repository}/src/add.test.ts`,
            "\nexport {};\n",
          ),
        until: () =>
          root.view.freshnessOf("crap") === "stale" ? true : undefined,
      });

      expect(elapsedMs).toBeLessThan(limitMs);
    },
    REAL_TEST_TIMEOUT,
  );
});
