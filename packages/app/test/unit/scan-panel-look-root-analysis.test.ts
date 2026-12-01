import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { webkit } from "../../src/look-page";
import { planRequestOf, scanPanel } from "../../src/scan-panel-model";
import { disposeRoots, timeEndToEnd, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import {
  afterOpen,
  sampleFiles,
  sensorsOf,
  settledRun,
} from "../rescan-support";
import {
  eachGroup,
  type Facts,
  GROUPS_ANALYSIS,
  scanPanelFacts,
} from "../scan-panel-look-root-support";

describe.skipIf(webkit === undefined)("the Scan panel", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    f = (await scanPanelFacts([...eachGroup(GROUPS_ANALYSIS)])).facts;
  }, scaledTimeout(900000));

  it("names the rule kinds core published in the unknown-language sentence, and no sentence after a failed read", () => {
    const sentence =
      "so their test-file, supertype and private-import findings are unknown, not clean.";

    expect(f.unknownKinds.read).toContain(sentence);
    expect(f.unknownKinds.failed).not.toContain(sentence);
  });

  it("names a partly checked language in the Structural analysis detail and nowhere else", () => {
    const sentence =
      "Python is not checked for supertype links, so those findings are unknown, not clean.";

    expect(f.partlyChecked.published.row).toContain(sentence);
    expect(f.partlyChecked.published.summary).not.toContain(sentence);
    expect(f.partlyChecked.unset.row ?? "").not.toContain(sentence);
    expect(f.partlyChecked.failed.row ?? "").not.toContain(sentence);
  });

  it("re-asks the plan when the published revision key changes and not otherwise", () => {
    expect(f.revisionAsks.first).toBeGreaterThan(0);
    expect(f.revisionAsks.unchanged).toBe(f.revisionAsks.first);
    expect(f.revisionAsks.changed).toBeGreaterThan(f.revisionAsks.first);
  });
});

describe("the Structural analysis row's age over the in-process service", () => {
  afterEach(disposeRoots);

  it(
    "takes the structure sensor status time from the structure file's modified time after a scan",
    async () => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        files: sampleFiles(),
        ticks: {
          describe: false,
          analysis: true,
          sensors: false,
          ticked: [],
          remembered: false,
        },
        alignedWallClock: true,
      });
      const opened = await afterOpen(root);
      const host = root.view.explorer()?.host;

      host?.run(null);
      await settledRun(root, opened);

      const file = `${root.repository}/.recognizer/cache/findings/structure.json`;
      const stamp = root.io.files.modified(file);

      expect(stamp).not.toBeNull();

      const read = await untilHolds(root.service, () =>
        root.view.loaded()?.sensors.find(({ name }) => name === "structure"),
      );

      expect(read).toMatchObject({ status: "ran", modifiedMs: stamp });
    },
    scaledTimeout(180_000),
  );

  const TICKS = {
    describe: false,
    analysis: true,
    sensors: false,
    ticked: [],
    remembered: false,
  };

  const structureRow = async (
    root: Awaited<ReturnType<typeof inProcessAppRoot>>,
    ranAt: Record<string, number>,
  ) => {
    const host = root.view.explorer()?.host;
    const loaded = root.view.loaded();

    if (host === undefined || loaded === null) {
      return undefined;
    }

    const inputs = await host.port.inputs();
    const input = {
      scan: host.scan(),
      config: inputs.config,
      registeredSensors: inputs.registeredSensors,
      describerRegistered: true,
      sensors: loaded.sensors,
      lines: { modules: loaded.modules },
      descriptions: host.descriptions(),
      ticks: host.ticks(),
      scans: loaded.repository,
      run: {
        ...host.runState(),
        ranAt: { ...host.runState().ranAt, ...ranAt },
      },
      scanning: host.running(),
      now: Date.now(),
      installed: await host.port.sensorList(),
      tests: loaded.tests ?? null,
    };
    const plan = await host.plan(planRequestOf(input));

    return scanPanel({
      ...input,
      plan: { view: plan, settled: true },
    }).rows.find((row) => row.key === "structure")?.state;
  };

  const rowSettled = (
    root: Awaited<ReturnType<typeof inProcessAppRoot>>,
    ranAt: Record<string, number> = {},
  ) => {
    const seen: { state: unknown; pending: Promise<void> | null } = {
      state: undefined,
      pending: null,
    };

    return () => {
      if (seen.pending === null) {
        seen.pending = structureRow(root, ranAt)
          .then((next) => {
            seen.state = next;
          })
          .catch(() => {})
          .finally(() => {
            seen.pending = null;
          });
      }

      return seen.state as { kind: string; at?: number | null } | undefined;
    };
  };

  it(
    "reads current with the time the structure plugin finished when the panel started no run",
    async () => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        files: sampleFiles(),
        ticks: TICKS,
        alignedWallClock: true,
      });

      await afterOpen(root);

      const stamp = root.io.files.modified(
        `${root.repository}/.recognizer/cache/findings/structure.json`,
      );
      const row = rowSettled(root);

      expect(stamp).not.toBeNull();

      const { value } = await timeEndToEnd(root.service, {
        limitMs: 10_000,
        action: () => {},
        until: () => {
          const state = row();

          return state?.kind === "current" ? state : undefined;
        },
      });

      expect(root.service.started).toHaveLength(1);
      expect(value.at).toBe(
        root.view.explorer()?.host.runState().ranAt.structure,
      );
    },
    scaledTimeout(180_000),
  );

  it(
    "reads current with a run's time over the file's modified time when the run recorded one",
    async () => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        files: sampleFiles(),
        ticks: TICKS,
        alignedWallClock: true,
      });
      const opened = await afterOpen(root);
      const host = root.view.explorer()?.host;

      host?.run(null);
      await settledRun(root, opened);

      const stamp = root.io.files.modified(
        `${root.repository}/.recognizer/cache/findings/structure.json`,
      ) as number;
      const ranAt = stamp + 60_000;
      const row = rowSettled(root, { structure: ranAt });

      const { value } = await timeEndToEnd(root.service, {
        limitMs: 10_000,
        action: () => {},
        until: () => {
          const state = row();

          return state?.kind === "current" ? state : undefined;
        },
      });

      expect(value.at).toBe(ranAt);
    },
    scaledTimeout(180_000),
  );
});
