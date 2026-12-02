import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import {
  type Program,
  sensorManifest,
  sensorProgram,
} from "../../../cli/test/support/index";
import { untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";

const TIMEOUT = scaledTimeout(60000);
const CONFIG = "sensors:\n  ledger: {}\n  tally: {}\n";

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

function changing(name: string, state: { display: string; fails: boolean }) {
  const counts = { manifests: 0 };
  const base = sensorProgram(name);
  const program: Program = (call) => {
    if (call.args[0] !== "manifest") {
      return base(call);
    }

    counts.manifests += 1;

    if (state.fails) {
      return { started: true, status: 1, stdout: "", stderr: "broken now" };
    }

    return {
      started: true,
      status: 0,
      stdout: JSON.stringify({
        ...JSON.parse(sensorManifest(name)),
        display: state.display,
      }),
      stderr: "",
    };
  };

  return { counts, program };
}

async function opened() {
  const ledger = { display: "LEDGER", fails: false };
  const tally = { display: "TALLY", fails: false };
  const ledgerProgram = changing("ledger", ledger);
  const tallyProgram = changing("tally", tally);
  const root = await inProcessAppRoot({
    config: CONFIG,
    programs: {
      "recognizer-sense-ledger": ledgerProgram.program,
      "recognizer-sense-tally": tallyProgram.program,
    },
  });
  const host = await untilHolds(root.service, () => root.view.explorer()?.host);

  return { root, host, ledger, tally, ledgerProgram, tallyProgram };
}

async function displays(root: Root): Promise<Record<string, string>> {
  return Object.fromEntries(
    (await root.view.rows()).map((row) => [row.name, row.display]),
  );
}

async function untilDisplay(root: Root, name: string, display: string) {
  await untilHolds(root.service, async () =>
    (await displays(root))[name] === display ? true : undefined,
  );
}

describe("opening the Scan panel re-reads the installed sensors", () => {
  it(
    "shows a manifest that changed after the first read",
    async () => {
      const { root, host, ledger } = await opened();

      await untilDisplay(root, "ledger", "LEDGER");

      ledger.display = "LEDGER 2";

      await root.service.signal(2000);

      expect((await displays(root)).ledger).toBe("LEDGER");

      await host.port.rereadSensors();
      await untilDisplay(root, "ledger", "LEDGER 2");

      expect((await displays(root)).ledger).toBe("LEDGER 2");
    },
    TIMEOUT,
  );

  it(
    "keeps the readable sensor and reports the unreadable one with its reason",
    async () => {
      const { root, host, ledger, tally } = await opened();

      await untilDisplay(root, "ledger", "LEDGER");

      ledger.display = "LEDGER 3";
      tally.fails = true;

      await host.port.rereadSensors();
      await untilDisplay(root, "ledger", "LEDGER 3");

      const state = await root.service.call("repository.state", {
        repository: root.repository,
      });
      const entries = (
        state as unknown as {
          ok: { registry: { entries: { name: string; reason?: string }[] } };
        }
      ).ok.registry.entries;
      const unreadable = entries.find(({ name }) => name === "tally");

      expect(entries.map(({ name }) => name)).toEqual([
        "ledger",
        "tally",
        "structure",
      ]);
      expect(unreadable).toMatchObject({
        manifest: null,
        reason: expect.stringContaining("exited 1"),
      });
    },
    TIMEOUT,
  );

  it(
    "reads each registered manifest once per re-read and none on a revision",
    async () => {
      const { root, host, ledgerProgram, tallyProgram } = await opened();

      await untilDisplay(root, "ledger", "LEDGER");
      await root.service.signal(2000);

      const before = {
        ledger: ledgerProgram.counts.manifests,
        tally: tallyProgram.counts.manifests,
      };

      await root.service.signal(3000);

      expect(ledgerProgram.counts.manifests).toBe(before.ledger);
      expect(tallyProgram.counts.manifests).toBe(before.tally);

      await host.port.rereadSensors();
      await root.service.signal(500);

      expect(ledgerProgram.counts.manifests - before.ledger).toBe(1);
      expect(tallyProgram.counts.manifests - before.tally).toBe(1);
    },
    TIMEOUT,
  );
});
