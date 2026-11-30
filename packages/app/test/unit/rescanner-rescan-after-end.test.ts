import { IDLE_POLL_MS } from "recognizer";
import { afterEach, describe, expect, it } from "vitest";
import { typescriptScanner } from "../../../cli/test/support/index";
import { disposeRoots, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { Gate } from "../look-root";
import { afterOpen, sampleFiles, sensorsOf } from "../rescan-support";

afterEach(disposeRoots);

const FRESH = {
  describe: false,
  analysis: true,
  sensors: true,
  ticked: null,
  remembered: false,
};

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

const starts = (root: Root) =>
  root.view.tray.posted.filter((one) => /^Scan started/.test(one.input.text))
    .length;

const reaches = <T>(root: Root, find: () => T | undefined, label: string) =>
  untilHolds(root.service, find, 5_000, label);

async function opened(holds: Record<string, Gate> = {}) {
  const { config, programs } = sensorsOf({ alpha: {} });
  const root = await inProcessAppRoot({
    holds,
    config,
    programs: {
      ...programs,
      "recognizer-scan-typescript": typescriptScanner(),
    },
    files: sampleFiles(),
    ticks: FRESH,
    describing: { model: "m", batchSize: 3, confirmAboveUsd: 0 },
    alignedWallClock: true,
  });

  await afterOpen(root);

  const host = root.view.explorer()?.host;

  if (host === undefined) {
    throw new Error("no explorer after open");
  }

  return { root, host };
}

async function afterOneRescan() {
  const { root, host } = await opened();
  const startsBefore = starts(root);

  host.run(null);

  await reaches(
    root,
    () => (starts(root) > startsBefore ? true : undefined),
    "the first rescan to post its start",
  );
  await reaches(
    root,
    () => (host.running() ? undefined : true),
    "the panel to report idle after the first rescan",
  );

  expect(host.running()).toBe(false);

  return { root, host, startsBefore };
}

describe("a rescan asked for after a run ended", () => {
  it("a_rescan_asked_for_after_the_run_ended_starts_once_the_tail_finishes", async () => {
    const { root, host, startsBefore } = await afterOneRescan();

    host.run(null);

    await reaches(
      root,
      () => (starts(root) === startsBefore + 2 ? true : undefined),
      "the second rescan to post its start",
    );
    await reaches(
      root,
      () => (host.running() ? undefined : true),
      "the panel to report idle after the second rescan",
    );

    expect(starts(root)).toBe(startsBefore + 2);
  });

  it("a_rescan_asked_for_while_the_tail_is_held_open_starts_after_the_tail_is_released", async () => {
    const adopting = new Gate();
    const { root, host } = await opened({ "results.read": adopting });
    const startsBefore = starts(root);

    const runs = root.delivery.hold("run");

    adopting.hold();
    host.run(null);

    await root.service.signal(3000);
    runs.release();
    await root.service.signal(3000);
    await reaches(
      root,
      () => (host.running() ? undefined : true),
      "the panel to report idle while the tail is held",
    );

    host.run(null);
    adopting.open();

    await root.service.signal(IDLE_POLL_MS);

    await reaches(
      root,
      () => (starts(root) === startsBefore + 2 ? true : undefined),
      "the second rescan to post its start",
    );
    await reaches(
      root,
      () => (host.running() ? undefined : true),
      "the panel to report idle after the second rescan",
    );
    await root.service.signal(500);

    expect(starts(root)).toBe(startsBefore + 2);
  });

  it("a_rescan_asked_for_while_a_run_is_active_still_returns_the_run_in_flight", async () => {
    const { root, host } = await opened();
    const startsBefore = starts(root);
    const callsBefore = root.service.started.length;

    const first = host.run(null);
    const again = host.run(null);

    expect(host.running()).toBe(true);
    expect(again).toBe(first);

    await reaches(
      root,
      () => (starts(root) > startsBefore ? true : undefined),
      "the rescan to post its start",
    );
    await reaches(
      root,
      () => (host.running() ? undefined : true),
      "the panel to report idle",
    );
    await root.service.signal(500);

    expect(starts(root)).toBe(startsBefore + 1);
    expect(root.service.started.length).toBe(callsBefore + 1);
  });

  it("a_rescan_asked_for_twice_in_the_tail_window_starts_one_scan", async () => {
    const { root, host, startsBefore } = await afterOneRescan();

    host.run(null);
    host.run(null);

    await reaches(
      root,
      () => (starts(root) === startsBefore + 2 ? true : undefined),
      "the next rescan to post its start",
    );
    await reaches(
      root,
      () => (host.running() ? undefined : true),
      "the panel to report idle",
    );
    await root.service.signal(500);

    expect(starts(root)).toBe(startsBefore + 2);
  });
});
