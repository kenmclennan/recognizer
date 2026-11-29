import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { bridge } from "../app-harness";
import { appRoot, untilHolds } from "../roots";

const SCAN_CEILING_MS = 240_000;
const ISOLATION_TEST_TIMEOUT = scaledTimeout(SCAN_CEILING_MS) * 2;

async function opened(root: Awaited<ReturnType<typeof appRoot>>) {
  return untilHolds(
    root.service,
    () => root.view.explorer()?.host,
    SCAN_CEILING_MS,
  );
}

async function openedAndSurveyed(root: Awaited<ReturnType<typeof appRoot>>) {
  const host = await opened(root);

  await untilHolds(
    root.service,
    () =>
      !host.running() && (root.view.explorer()?.setupNotes ?? 0) > 0
        ? true
        : undefined,
    SCAN_CEILING_MS,
    "the open scan to end and the setup survey to be noted",
  );

  return host;
}

describe("two apps built in one test", () => {
  it(
    "a_second_app_in_one_test_detaches_the_first_apps_core_event_listeners",
    async () => {
      const first = await appRoot({ own: true });

      await openedAndSurveyed(first);

      const afterFirst = bridge.listeners.get("core-event")?.size ?? 0;

      expect(afterFirst).toBeGreaterThan(0);

      const second = await appRoot({ own: true });

      await openedAndSurveyed(second);

      expect(bridge.listeners.get("core-event")?.size ?? 0).toBe(afterFirst);
    },
    ISOLATION_TEST_TIMEOUT,
  );

  it(
    "events_from_the_second_service_do_not_reach_the_first_apps_view",
    async () => {
      const first = await appRoot({ own: true });

      await opened(first);

      const second = await appRoot({ own: true });

      const host = await opened(second);

      await untilHolds(
        second.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the second app's open scan to end",
      );

      const firstBefore = first.view.posted.length;
      const secondBefore = second.view.posted.length;

      host.run(null);

      await untilHolds(
        second.service,
        () => (second.view.posted.length > secondBefore ? true : undefined),
        SCAN_CEILING_MS,
      );

      await untilHolds(
        second.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the second app's scan to end",
      );

      expect(second.view.posted.length).toBeGreaterThan(secondBefore);
      expect(first.view.posted.length).toBe(firstBefore);
    },
    ISOLATION_TEST_TIMEOUT,
  );
});
