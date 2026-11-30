import { afterEach, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import {
  Gate,
  type Program,
  typescriptScanner,
} from "../../../cli/test/support/index";
import { planRequestOf, scanPanel } from "../../src/scan-panel-model";
import { disposeRoots, timeEndToEnd, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { digestOf } from "../look-root";
import {
  afterOpen,
  describerFailing,
  describerProgram,
  sampleFiles,
  sensorsOf,
  settledRun,
} from "../rescan-support";

const reflectingScanner = (): Program => {
  const base = typescriptScanner();

  return (call) => {
    const result = base(call);

    if (call.args[0] !== "run") {
      return result;
    }

    return Promise.resolve(result).then((done) => {
      reflect(call);

      return done;
    });
  };
};

function reflect(call: Parameters<Program>[0]): void {
  const output = call.args[call.args.indexOf("--output") + 1];
  const repository = call.args[1] as string;

  if (output === undefined) {
    return;
  }

  const scan = JSON.parse(call.files.readFile(output)) as {
    files: { path: string; hash: string }[];
  };

  for (const file of scan.files) {
    const path = `${repository}/${file.path}`;

    if (call.files.exists(path)) {
      file.hash = digestOf(call.files.readFile(path));
    }
  }

  call.files.writeFile(output, `${JSON.stringify(scan)}\n`);
}

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

const EDIT_LIMIT_MS = 10_000;
const RUN_CEILING_MS = 60_000;

const TICKS = {
  describe: true,
  analysis: false,
  sensors: false,
  ticked: [],
  remembered: false,
};

async function begin(describer: ReturnType<typeof describerProgram>) {
  const { config, programs } = sensorsOf({ alpha: {} });
  const root = await inProcessAppRoot({
    config,
    programs: {
      ...programs,
      "recognizer-scan-typescript": reflectingScanner(),
      "recognizer-describe-fake": describer,
    },
    describing: { model: "m", batchSize: 3, confirmAboveUsd: 0 },
    files: sampleFiles(),
    ticks: TICKS,
    alignedWallClock: true,
  });
  const opened = await afterOpen(root);
  const host = root.view.explorer()?.host;

  if (host === undefined) {
    throw new Error("no explorer after open");
  }

  return { root, opened, host };
}

const rowOf = async (root: Root) => {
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
    run: host.runState(),
    scanning: host.running(),
    now: Date.now(),
    installed: await host.port.sensorList(),
    tests: loaded.tests ?? null,
  };
  const plan = await host.plan(planRequestOf(input));

  return scanPanel({ ...input, plan: { view: plan, settled: true } }).rows.find(
    (row) => row.key === "describe",
  )?.state.kind;
};

const watched = (root: Root) => {
  const seen: { kind: string | undefined; pending: Promise<void> | null } = {
    kind: undefined,
    pending: null,
  };

  const read = () => {
    if (seen.pending === null) {
      seen.pending = rowOf(root)
        .then((next) => {
          seen.kind = next;
        })
        .finally(() => {
          seen.pending = null;
        });
    }

    return seen.kind;
  };

  return Object.assign(read, {
    settled: async () => {
      await seen.pending;
    },
  });
};

const until = async (
  root: Root,
  accepts: (kind: string | undefined) => boolean,
  label: string,
) => {
  const read = watched(root);

  await untilHolds(
    root.service,
    () => (accepts(read()) ? true : undefined),
    RUN_CEILING_MS,
    label,
  );
  await read.settled();
};

const reaches = (root: Root, kind: string, label: string) =>
  until(root, (read) => read === kind, label);

afterEach(disposeRoots);

describe("the Descriptions row over the in-process service", () => {
  it(
    "reads current when a describe finishes and out of date after an edit with no rescan",
    async () => {
      const { root, opened, host } = await begin(describerProgram());

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, "current", "the Descriptions row to read current");

      const module = root.view.loaded()?.modules[0] as string;
      const read = watched(root);

      await root.service.call("changes.take", {
        repository: root.repository,
        window: "w-1",
      });
      await root.service.call("changes.adopt", {
        repository: root.repository,
        window: "w-1",
      });

      const { elapsedMs, limitMs } = await timeEndToEnd(root.service, {
        limitMs: EDIT_LIMIT_MS,
        action: () => {
          root.io.files.writeFile(
            `${root.repository}/${module}`,
            "export const edited = 2;\n",
          );
        },
        until: () => (read() === "out-of-date" ? true : undefined),
      });

      await read.settled();

      expect(elapsedMs).toBeLessThan(limitMs);
    },
    scaledTimeout(180_000),
  );

  it(
    "reads failed, not running, when the describe fails on every file",
    async () => {
      const { root, opened, host } = await begin(
        describerFailing({ "": "no" }),
      );

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, "failed", "the Descriptions row to read failed");

      expect(host.running()).toBe(false);
    },
    scaledTimeout(180_000),
  );

  it(
    "reads the outcome, not running, when the describe is stopped",
    async () => {
      const hold = new Gate();

      hold.hold();

      const { root, opened, host } = await begin(describerProgram(hold));

      host.run(null);
      await untilHolds(root.service, () =>
        host.describeProgress() === null ? undefined : true,
      );

      const stopping = host.stop();

      await settledRun(root, opened);
      await stopping;

      await until(
        root,
        (kind) => kind !== undefined && kind !== "running",
        "the Descriptions row to leave running",
      );

      expect(host.running()).toBe(false);
    },
    scaledTimeout(180_000),
  );
});
