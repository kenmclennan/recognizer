import { describe, expect, it } from "vitest";
import type { SetupSurveyRead } from "../../src/setup-port";
import { untilHolds } from "../roots";
import {
  manifestOf,
  openedHost,
  REAL_TEST_TIMEOUT,
  realRoot,
  SCAN_CEILING_MS,
  SENSORS,
} from "./real-support";

describe("what real plugin data puts on screen", () => {
  it(
    "each sensor row shows the display, title and published entries its own manifest prints",
    async () => {
      const root = await realRoot("python");
      const host = await openedHost(root);

      const installed = await host.port.sensorList();

      expect(installed.status).toBe("ok");

      if (installed.status !== "ok") {
        return;
      }

      for (const command of SENSORS) {
        const manifest = manifestOf(command);
        const sensor = installed.sensors.find(
          ({ name }) => name === manifest.name,
        );

        expect(sensor, `${command} is listed`).toBeDefined();
        expect(sensor?.display).toBe(manifest.display);
        expect(sensor?.description ?? "").toBe(manifest.description ?? "");
        expect(sensor?.expansion).toBe(manifest.expansion);
        expect(sensor?.metrics.map(({ label }) => label)).toEqual(
          (manifest.metrics ?? []).map(({ label }) => label),
        );

        const published = new Set(
          (manifest.principles ?? []).map(({ id }) => id),
        );

        for (const finding of sensor?.findings ?? []) {
          const principle = (finding as { principle?: string }).principle;

          if (principle !== undefined && published.size > 0) {
            expect(published.has(principle)).toBe(true);
          }
        }
      }

      const rows = await root.view.rows();

      for (const command of SENSORS) {
        const manifest = manifestOf(command);
        const row = rows.find(({ name }) => name === manifest.name);

        expect(row?.display).toBe(manifest.display);
        expect(row?.title).toBe(
          `${manifest.expansion === undefined ? "" : `${manifest.expansion} `}${
            manifest.description === undefined || manifest.description === ""
              ? manifest.display
              : manifest.description
          }`,
        );
      }
    },
    REAL_TEST_TIMEOUT,
  );

  it(
    "the setup flow and the health line word each registered sensor as its own manifest does",
    async () => {
      const root = await realRoot("typescript", { ticked: ["crap"] });

      await openedHost(root);

      const { SetupSource } = await import("../../src/setup-source");

      void new SetupSource().survey(false, () => {});

      const outcome = await untilHolds(
        root.service,
        () =>
          root.service.lines
            .map((line) => (line as { outcome?: unknown }).outcome)
            .find(
              (one) =>
                (one as { survey?: unknown } | undefined)?.survey !== undefined,
            ),
        SCAN_CEILING_MS,
      );

      const read = outcome as Extract<SetupSurveyRead, { status: "ok" }>;

      expect(read.status).toBe("ok");

      const manifest = manifestOf("recognizer-sense-crap");
      const check = read.survey.checks.find(({ id }) => id === manifest.name);

      expect(check, `${manifest.name} is in the setup survey`).toBeDefined();
      expect(check?.display).toBe(manifest.display);
      expect(check?.description ?? "").toBe(manifest.description ?? "");
      expect(check?.runs_tests).toBe(true);

      expect(read.doctor.status).toBe("ok");

      if (read.doctor.status !== "ok") {
        return;
      }

      const report = JSON.stringify(read.doctor.report);

      expect(report).not.toContain("undefined");
      expect(read.doctor.report.problems, report).toBe(0);
    },
    REAL_TEST_TIMEOUT,
  );
});
