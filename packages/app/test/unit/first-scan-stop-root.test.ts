import { describe, expect, it } from "vitest";
import { Gate, typescriptScanner } from "../../../cli/test/support/index";
import type { OpenModel } from "../../src/scan-open-model";
import { untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";

const TEST_TIMEOUT = 60_000;

async function heldFirstScan(held: boolean, heldKinds: "run"[] = []) {
  const gate = new Gate();
  const begun: string[] = [];

  gate.hold();

  const root = await inProcessAppRoot({
    held: heldKinds,
    programs: {
      "recognizer-scan-typescript": typescriptScanner({
        gate,
        before: (call) => {
          begun.push(call.args[0] ?? "");
        },
      }),
    },
  });
  const record = held ? root.delivery.hold("outcome") : null;

  await untilHolds(root.service, () =>
    begun.includes("run") ? true : undefined,
  );

  const open = await untilHolds(root.service, () => root.view.opens[0]);

  open.actions.stop();

  await root.service.signal(3000);

  return { root, open, record, gate };
}

const titleOf = (model: OpenModel) =>
  model.kind === "stopped" ? model.title : "";

describe("stopping the first scan", () => {
  it(
    "stopping the first scan ends the overlay on the stopped record",
    async () => {
      const { root, open } = await heldFirstScan(true);

      await root.service.signal(3000);

      const renders = root.view.opens.flatMap((one) => one.renders);
      const settled = renders.length;

      await root.service.signal(3000);

      expect(root.view.shown).toContain("open");
      expect(renders.length).toBeGreaterThan(0);

      const latest = root.view.opens[root.view.opens.length - 1];
      const last = latest?.renders[latest.renders.length - 1] as OpenModel;

      expect(last.kind).toBe("stopped");
      expect(titleOf(last)).toBe("Scan stopped");
      expect(root.view.opens.flatMap((one) => one.renders)).toHaveLength(
        settled,
      );
      expect(open.removed).toBe(true);

      const stoppedAt = renders.findIndex((model) => model.kind === "stopped");

      expect(stoppedAt).toBeGreaterThanOrEqual(0);

      for (const model of renders.slice(stoppedAt)) {
        expect(model.kind).toBe("stopped");
      }

      expect(
        renders
          .slice(stoppedAt)
          .some(
            (model) =>
              model.kind === "progress" && model.stage === "Finishing the scan",
          ),
      ).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "stopping the first scan whose run resolves ends the overlay once",
    async () => {
      const { root, record } = await heldFirstScan(true);

      record?.release();
      await root.service.signal(3000);

      const stopped = root.view.opens
        .flatMap((one) => one.renders)
        .filter((model) => model.kind === "stopped");

      expect(stopped).toHaveLength(1);
      expect(root.view.opens.filter((one) => !one.removed)).toHaveLength(1);
      expect(root.view.messages).toEqual([]);
    },
    TEST_TIMEOUT,
  );

  it(
    "stopping the first scan before its run begins ends the overlay on the stopped record",
    async () => {
      const { root, open } = await heldFirstScan(true, ["run"]);

      await root.service.signal(3000);

      expect(root.view.opens.length).toBeGreaterThanOrEqual(1);
      expect(root.view.opens).toHaveLength(2);

      const latest = root.view.opens[root.view.opens.length - 1];
      const last = latest?.renders[latest.renders.length - 1] as OpenModel;

      expect(last.kind).toBe("stopped");
      expect(titleOf(last)).toBe("Scan stopped");
      expect(open.removed).toBe(true);

      root.delivery.hold("run").release();
      root.delivery.hold("outcome").release();
    },
    TEST_TIMEOUT,
  );
});
