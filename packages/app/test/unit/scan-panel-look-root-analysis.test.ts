import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { webkit } from "../../src/look-page";
import { planRequestOf, scanPanel } from "../../src/scan-panel-model";
import { disposeRoots, timeEndToEnd } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import {
  afterOpen,
  sampleFiles,
  sensorsOf,
  settledRun,
  untilTogether,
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

  it("names the rule kinds core published in the unknown-language sentence", () => {
    const sentence =
      "so their test-file, supertype and private-import findings are unknown, not clean.";

    expect(f.unknownKinds.read).toContain(sentence);
  });

  it("re-asks the plan when the published revision key changes and not otherwise", () => {
    expect(f.revisionAsks.first).toBeGreaterThan(0);
    expect(f.revisionAsks.unchanged).toBe(f.revisionAsks.first);
    expect(f.revisionAsks.changed).toBeGreaterThan(f.revisionAsks.first);
  });
});

describe("the Structural analysis row's age over the in-process service", () => {
  afterEach(disposeRoots);

  const withStructure = () => {
    const { config, programs } = sensorsOf({ alpha: {} });

    return { config: `${config}  structure: {}\n`, programs };
  };

  const TICKS = {
    describe: false,
    sensors: false,
    ticked: ["structure"],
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
      const { config, programs } = withStructure();
      const root = await inProcessAppRoot({
        config,
        programs,
        files: sampleFiles(),
        ticks: TICKS,
        alignedWallClock: true,
      });

      await afterOpen(root);

      const file = `${root.repository}/.recognizer/cache/findings/structure.json`;
      const other = root.second();

      other.send("scan.start", {
        repository: root.repository,
        describe: false,
        sense: ["structure"],
      });
      await untilTogether(root, other, () =>
        root.io.files.modified(file) === null ? undefined : true,
      );

      const row = rowSettled(root);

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
      const { config, programs } = withStructure();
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

  const scannedRoot = async () => {
    const { config, programs } = withStructure();
    const root = await inProcessAppRoot({
      config,
      programs,
      files: sampleFiles(),
      ticks: TICKS,
      alignedWallClock: true,
    });
    const opened = await afterOpen(root);

    root.view.explorer()?.host.run(null);
    await settledRun(root, opened);

    return root;
  };

  const structureStatuses = (
    root: Awaited<ReturnType<typeof inProcessAppRoot>>,
  ) =>
    root.view.loaded()?.sensors.filter(({ name }) => name === "structure") ??
    [];

  it(
    "gives the structure sensor's status no time after a scan, and lists it once",
    async () => {
      const root = await scannedRoot();
      const statuses = structureStatuses(root);

      expect(statuses).toHaveLength(1);
      expect(statuses[0]?.status).toBe("ran");
      expect(statuses[0]?.modifiedMs).toBeNull();
    },
    scaledTimeout(180_000),
  );

  it(
    "takes the structure sensor's status time from a stored document's reported_at",
    async () => {
      const root = await scannedRoot();
      const file = `${root.repository}/.recognizer/cache/findings/structure.json`;
      const document = JSON.parse(root.io.files.readFile(file)) as Record<
        string,
        unknown
      >;

      root.io.files.writeFile(
        file,
        JSON.stringify({
          ...document,
          reported_at: "2026-11-24T10:00:00.000Z",
        }),
      );

      const { value } = await timeEndToEnd(root.service, {
        limitMs: 10_000,
        action: () => {},
        until: () => {
          const statuses = structureStatuses(root);

          return statuses[0]?.modifiedMs == null ? undefined : statuses;
        },
      });

      expect(value).toHaveLength(1);
      expect(value[0]?.modifiedMs).toBe(Date.parse("2026-11-24T10:00:00.000Z"));
    },
    scaledTimeout(180_000),
  );
});
