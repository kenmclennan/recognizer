import { describe, expect, it } from "vitest";
import {
  endMessages,
  manifestOf,
  openedHost,
  REAL_TEST_TIMEOUT,
  realRoot,
  SCANNERS,
  SENSORS,
  scanToEnd,
  trayTexts,
} from "./real-support";

describe("regressions only real plugins reproduce", () => {
  it(
    "REC-955: no string the app shows for a plugin is its raw id where the manifest publishes a different display",
    async () => {
      const root = await realRoot("typescript", { ticked: ["crap"] });

      await scanToEnd(root, ["crap"]);

      const rows = await root.view.rows();
      const shown = [
        ...trayTexts(root.view),
        ...root.view.scanLines.filter((line): line is string => line !== null),
        ...root.view.progress.filter((line): line is string => line !== null),
        ...rows.flatMap(({ display, title }) => [display, title]),
      ];

      for (const command of [
        ...SCANNERS.map((one) => one.command),
        ...SENSORS,
      ]) {
        const manifest = manifestOf(command);

        if (manifest.display === manifest.name) {
          continue;
        }

        expect(shown, `${command} shown raw`).not.toContain(manifest.name);
      }

      const crap = manifestOf("recognizer-sense-crap");

      expect(rows.find(({ name }) => name === crap.name)?.display).toBe(
        crap.display,
      );
    },
    REAL_TEST_TIMEOUT,
  );

  it(
    "REC-1010: each of five fast scans posts one end message, and the C.R.A.P. run reaches ran",
    async () => {
      const fast = await realRoot("rust");
      const host = await openedHost(fast);

      for (let attempt = 1; attempt <= 5; attempt++) {
        host.run(null);

        const ended = await waitForEnds(fast, attempt);

        expect(
          ended.length,
          `REC-1010 attempt ${attempt}: end messages ${JSON.stringify(ended)}`,
        ).toBe(attempt);
      }

      const slow = await realRoot("typescript", { ticked: ["crap"] });

      const state = await scanToEnd(slow, ["crap"]).catch(
        (error: unknown) =>
          `REC-1010 crap run never ended: ${String(error)}; posted ${JSON.stringify(trayTexts(slow.view))}`,
      );

      expect(state).toBe("finished");

      const run = (await openedHost(slow)).runView?.()?.run;

      expect(
        endMessages(slow.view),
        "REC-1010 crap run end messages",
      ).toHaveLength(1);
      expect(endMessages(slow.view)[0]).toMatch(/^Scan complete - /);
      expect(run?.ran ?? [], "REC-1010 crap run ran").toContain("crap");
    },
    REAL_TEST_TIMEOUT * 2,
  );
});

async function waitForEnds(
  root: Awaited<ReturnType<typeof realRoot>>,
  count: number,
): Promise<string[]> {
  const { untilHolds } = await import("../roots");

  await untilHolds(
    root.service,
    () => (endMessages(root.view).length >= count ? true : undefined),
    30_000,
  ).catch(() => {
    throw new Error(
      `REC-1010 attempt ${count}: no end message after 30 seconds, posted ${JSON.stringify(trayTexts(root.view))}`,
    );
  });
  await root.service.signal(1_000);

  return endMessages(root.view);
}
